/**
 * The studio's information hierarchy.
 *
 * WHY THIS EXISTS
 * The first cut collapsed two orthogonal questions into one list of seven
 * "families", and the seams showed: `plumbing` was a category of thing
 * pretending to be a destination, and a `component` lived in three places with
 * three identities - the "screens" family, the trigger column of every flow
 * using it, and its own preview dropdown.
 *
 * The two questions are separate and both are needed:
 *
 *   CATEGORY (what kind of thing is this?)  -> six, below. Groups and filters.
 *   REACH    (how do you get to it?)        -> a flow, the catalogue, or both.
 *
 * Navigation answers REACH only. There are exactly two destinations: a flow,
 * or the catalogue. Categories group and filter WITHIN the catalogue and are
 * never destinations themselves - seven doors with eleven kinds behind each is
 * the depth that menu research rules out.
 *
 * Category names follow the same rule the label layer follows: accurate beats
 * friendly. A lossy-but-friendly name has to be unlearned later.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields or new enum
 * members only.
 */
import type { WorkspaceDeclaration } from "@slopmissle/dsl";

export const ontologyContractVersion = 1;

/**
 * What kind of thing a declaration is.
 *
 * `invariant` belongs to `data`, not `access`: it constrains what values may
 * exist, not who may act. Moving it is what makes both categories defensible
 * rather than leaving `access` as a bag.
 */
export type Category = "data" | "behaviour" | "interface" | "access" | "appearance" | "infrastructure";

export const categories: readonly Category[] = [
  "data",
  "behaviour",
  "interface",
  "access",
  "appearance",
  "infrastructure",
];

/** How a declaration is reached. Drives navigation; nothing else does. */
export type Reach =
  /** Only ever seen inside a journey (an action, a mutation's consequence). */
  | "flow"
  /** Only ever configured directly (tokens, adapters, targets). */
  | "catalogue"
  /** Both: reusable parts and shared rules (components, entities, roles). */
  | "both";

export interface CategoryPresentation {
  category: Category;
  /** Plain, accurate heading. No invented vocabulary. */
  title: string;
  /** One sentence saying what belongs here, in the user's terms. */
  blurb: string;
}

export interface Placement {
  category: Category;
  reach: Reach;
  /**
   * True when this declaration can appear in more than one flow and should
   * carry a shared-with badge wherever it is drawn.
   */
  shareable: boolean;
}

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

/**
 * Every declaration keyword the grammar can produce, with its category and its
 * reach. The keyword set is the same one `flow-model.ts` classifies - the whole
 * `Declaration` union of `packages/dsl/src/slopmissle.langium` plus `target`,
 * which the workspace model surfaces as a declaration.
 *
 * `tests/studio-ontology.test.ts` derives the keyword set from the grammar
 * itself and fails when a new declaration is not listed here, so a grammar
 * addition cannot land silently unclassified.
 *
 * REACH, read literally:
 *   `flow`      - drawn in a strip column and nowhere else.
 *   `both`      - drawn in strips AND listed in the catalogue: the reusable
 *                 parts and shared rules. These are the shareable ones.
 *   `catalogue` - configured directly, never drawn inside a journey.
 */
const placementByKind: Readonly<Record<string, Readonly<{ category: Category; reach: Reach }>>> = {
  // -- data: what the app keeps, and what must stay true of it. ------------
  type: { category: "data", reach: "catalogue" },
  trait: { category: "data", reach: "catalogue" },
  entity: { category: "data", reach: "both" },
  relation: { category: "data", reach: "catalogue" },
  asset: { category: "data", reach: "catalogue" },
  migration: { category: "data", reach: "catalogue" },
  // Constraints over values. `invariant` is here, not in `access`: it says what
  // may exist, not who may act. `consistency`, `spec` and `property` are the
  // same claim written three ways; `classification` and `deprecation` govern
  // what a stored field may hold and for how long.
  invariant: { category: "data", reach: "both" },
  consistency: { category: "data", reach: "catalogue" },
  spec: { category: "data", reach: "catalogue" },
  property: { category: "data", reach: "catalogue" },
  classification: { category: "data", reach: "catalogue" },
  deprecation: { category: "data", reach: "catalogue" },

  // -- behaviour: what the app does, on request and on its own. ------------
  query: { category: "behaviour", reach: "flow" },
  mutation: { category: "behaviour", reach: "flow" },
  action: { category: "behaviour", reach: "flow" },
  transaction: { category: "behaviour", reach: "catalogue" },
  function: { category: "behaviour", reach: "catalogue" },
  predicate: { category: "behaviour", reach: "catalogue" },
  handler: { category: "behaviour", reach: "catalogue" },
  integration: { category: "behaviour", reach: "catalogue" },
  mcpServer: { category: "behaviour", reach: "catalogue" },
  webhook: { category: "behaviour", reach: "flow" },
  agent: { category: "behaviour", reach: "catalogue" },
  handoff: { category: "behaviour", reach: "catalogue" },
  process: { category: "behaviour", reach: "catalogue" },
  saga: { category: "behaviour", reach: "catalogue" },
  test: { category: "behaviour", reach: "catalogue" },
  // What happens on its own afterwards is still what the app does.
  event: { category: "behaviour", reach: "flow" },
  subscription: { category: "behaviour", reach: "flow" },
  effect: { category: "behaviour", reach: "flow" },
  workflow: { category: "behaviour", reach: "flow" },
  schedule: { category: "behaviour", reach: "flow" },
  job: { category: "behaviour", reach: "flow" },
  outbox: { category: "behaviour", reach: "flow" },
  sync: { category: "behaviour", reach: "catalogue" },
  collaboration: { category: "behaviour", reach: "catalogue" },

  // -- interface: what a person sees, and the state behind it. -------------
  // A `component` is a reusable interface part, not a screen, and it has ONE
  // home: here. It reaches into flows too, which is what earns it a
  // shared-with count wherever it is drawn.
  component: { category: "interface", reach: "both" },
  view: { category: "interface", reach: "flow" },
  layout: { category: "interface", reach: "catalogue" },
  shellLayout: { category: "interface", reach: "catalogue" },
  navigation: { category: "interface", reach: "catalogue" },
  localState: { category: "interface", reach: "flow" },
  derivedState: { category: "interface", reach: "flow" },
  serverState: { category: "interface", reach: "flow" },
  // `sessionState` names the signed-in principal and is app-wide; nothing hangs
  // off it, so it is never drawn inside a journey.
  sessionState: { category: "interface", reach: "catalogue" },

  // -- access: who someone is, and what they are allowed to do. ------------
  identity: { category: "access", reach: "catalogue" },
  role: { category: "access", reach: "both" },
  capability: { category: "access", reach: "both" },
  policy: { category: "access", reach: "catalogue" },
  authentication: { category: "access", reach: "catalogue" },
  relationship: { category: "access", reach: "catalogue" },
  permission: { category: "access", reach: "catalogue" },
  authorization: { category: "access", reach: "catalogue" },
  audit: { category: "access", reach: "catalogue" },
  consent: { category: "access", reach: "catalogue" },

  // -- appearance: type, colour, spacing and the assets that carry them. ---
  designToken: { category: "appearance", reach: "catalogue" },
  designAsset: { category: "appearance", reach: "catalogue" },
  designSystem: { category: "appearance", reach: "catalogue" },
  designStyle: { category: "appearance", reach: "catalogue" },
  localization: { category: "appearance", reach: "catalogue" },
  translation: { category: "appearance", reach: "catalogue" },

  // -- infrastructure: where the app runs and what it runs against. --------
  persistence: { category: "infrastructure", reach: "catalogue" },
  target: { category: "infrastructure", reach: "catalogue" },
  deployment: { category: "infrastructure", reach: "catalogue" },
  configuration: { category: "infrastructure", reach: "catalogue" },
  feature: { category: "infrastructure", reach: "catalogue" },
  observe: { category: "infrastructure", reach: "catalogue" },
  budget: { category: "infrastructure", reach: "catalogue" },
  rateLimit: { category: "infrastructure", reach: "catalogue" },
  idempotencyPolicy: { category: "infrastructure", reach: "catalogue" },
  queryCache: { category: "infrastructure", reach: "catalogue" },
  searchIndex: { category: "infrastructure", reach: "catalogue" },
  searchAdapter: { category: "infrastructure", reach: "catalogue" },
  vectorIndex: { category: "infrastructure", reach: "catalogue" },
  vectorAdapter: { category: "infrastructure", reach: "catalogue" },
  embeddingProvider: { category: "infrastructure", reach: "catalogue" },
  blobStore: { category: "infrastructure", reach: "catalogue" },
  blobAdapter: { category: "infrastructure", reach: "catalogue" },
  cacheAdapter: { category: "infrastructure", reach: "catalogue" },
  keyValueStore: { category: "infrastructure", reach: "catalogue" },
  keyValueAdapter: { category: "infrastructure", reach: "catalogue" },
  schedulerAdapter: { category: "infrastructure", reach: "catalogue" },
};

/**
 * What an unclassified keyword gets. A kind the grammar grows without this
 * table growing with it is wiring the studio does not understand yet, and
 * `infrastructure`/`catalogue` is the honest place to draw it: visible,
 * configurable, and claiming nothing about journeys. The coverage test is what
 * makes this a safety net rather than a hiding place.
 */
const unclassified: Readonly<{ category: Category; reach: Reach }> = { category: "infrastructure", reach: "catalogue" };

/** Total over every declaration kind in the grammar. Never throws. */
export function categoryOf(kind: string): Category {
  return (placementByKind[kind] ?? unclassified).category;
}

/** Total over every declaration kind. Never throws. */
export function reachOf(kind: string): Reach {
  return (placementByKind[kind] ?? unclassified).reach;
}

/**
 * Category and reach together, plus whether it is shareable across flows.
 *
 * `shareable` tracks reach `both` exactly: a declaration listed in the
 * catalogue AND drawn in strips is by definition one many journeys can pull in,
 * which is what the shared-with count reports. It is a separate field because
 * the two can come apart later; today they do not.
 *
 * Takes any `{ kind }`, so the catalogue can ask about an entry it holds only
 * as an id without rebuilding the declaration.
 */
export function placementOf(declaration: WorkspaceDeclaration | { kind: string }): Placement {
  const reach = reachOf(declaration.kind);
  return { category: categoryOf(declaration.kind), reach, shareable: reach === "both" };
}

/**
 * Headings and blurbs for the catalogue, in `categories` order.
 *
 * Plain names. `data` is not "Things", `infrastructure` is not "Plumbing": a
 * friendly name that loses the distinction costs more to unlearn than a plain
 * one costs to read.
 */
const presentations: Readonly<Record<Category, CategoryPresentation>> = {
  data: {
    category: "data",
    title: "Data",
    blurb: "The records the app keeps, how they relate, and what must stay true of the values in them.",
  },
  behaviour: {
    category: "behaviour",
    title: "Behaviour",
    blurb: "What the app does when it is asked, and what it goes on to do on its own afterwards.",
  },
  interface: {
    category: "interface",
    title: "Interface",
    blurb: "The screens people open, the reusable parts those screens are built from, and the state behind them.",
  },
  access: {
    category: "access",
    title: "Access",
    blurb: "Who someone is, what they are allowed to do, and the record kept of what they did.",
  },
  appearance: {
    category: "appearance",
    title: "Appearance",
    blurb: "Type, colour, spacing and the design assets every screen draws from.",
  },
  infrastructure: {
    category: "infrastructure",
    title: "Infrastructure",
    blurb: "Where the app runs and what it runs against: storage, adapters, build targets, configuration and limits.",
  },
};

export function categoryPresentation(): CategoryPresentation[] {
  return categories.map((category) => presentations[category]);
}

/** One category's heading and blurb. */
export function presentationOf(category: Category): CategoryPresentation {
  return presentations[category];
}

/** Every kind this module classifies, for a coverage test against the grammar. */
export const classifiedKinds: readonly string[] = Object.keys(placementByKind).sort();
