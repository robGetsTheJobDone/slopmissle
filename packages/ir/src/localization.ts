import type { ApplicationIr, Node } from "./index.js";
import type { RenderNode } from "./layers/interface.js";

/**
 * Translation in Slopmissle is keyed by the text itself. Whatever is written
 * in a screen is the default language; a `translation` block gives the same
 * text in another one. This module is the single place that decides which
 * text counts, so the compiler's completeness check and the hosts' lookups can
 * never disagree about it.
 */

export interface TranslatableText {
  text: string;
  /** Where the text is written, for diagnostics: `view Deck`, `mutation Decide`. */
  owners: string[];
}

export interface ApplicationLocalization {
  defaultLocale: string;
  locales: string[];
  /** Per non-default locale: text in the default language -> text in that locale. */
  messages: Record<string, Record<string, string>>;
}

export interface TranslationProblem {
  code:
    | "MISSING_TRANSLATION"
    | "UNUSED_TRANSLATION"
    | "DUPLICATE_TRANSLATION"
    | "UNKNOWN_TRANSLATION_LOCALE"
    | "TRANSLATION_FOR_DEFAULT_LOCALE"
    | "DUPLICATE_TRANSLATION_LOCALE"
    | "DUPLICATE_LOCALIZATION"
    | "INVALID_LOCALE"
    | "DEFAULT_LOCALE_NOT_LISTED"
    | "TRANSLATION_WITHOUT_LOCALIZATION"
    | "UNKNOWN_LOCALE_SWITCH"
    | "TEXT_TYPE_OUTSIDE_COMPONENT"
    | "TEXT_USED_AS_DATA"
    | "TEXT_PASSED_AS_DATA"
    | "TEXT_LITERAL_IN_EXPRESSION"
    | "UNTRANSLATABLE_PROP_TEXT";
  message: string;
  targetId?: string;
}

/** BCP 47 as far as an application needs it: `en`, `pt-BR`, `zh-Hant-TW`. */
export const localePattern = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;

type MutationStatements = Extract<Node, { kind: "mutation" }>["statements"];
type ComponentNode = Extract<Node, { kind: "component" }>;
type TypeExpression = ComponentNode["props"][number]["valueType"];
type Expression = Extract<RenderNode, { kind: "text" }>["value"];

/** `text` or `optional<text>`: words for a person, as opposed to data. */
export function isTextType(valueType: TypeExpression): boolean {
  if (valueType.kind === "optional") return isTextType(valueType.value);
  return valueType.kind === "primitive" && valueType.name === "text";
}

/** The `text` props of every component, by component id. */
function textPropsByComponent(ir: ApplicationIr): Map<string, Set<string>> {
  return new Map(ir.nodes
    .filter((node): node is ComponentNode => node.kind === "component")
    .map((component) => [
      component.id,
      new Set(component.props.filter((prop) => isTextType(prop.valueType)).map((prop) => prop.name)),
    ]));
}

const hasLetters = (value: unknown): value is string => typeof value === "string" && /\p{L}/u.test(value);

function renderText(
  tree: readonly RenderNode[],
  add: (text: string | undefined) => void,
  switches: string[],
  textProps: ReadonlyMap<string, ReadonlySet<string>>,
): void {
  const nested = (children: readonly RenderNode[]): void => renderText(children, add, switches, textProps);
  for (const node of tree) {
    switch (node.kind) {
      case "text":
        if (node.value.kind === "literal" && typeof node.value.value === "string") add(node.value.value);
        break;
      case "image":
        if (node.alt.kind === "literal" && typeof node.alt.value === "string") add(node.alt.value);
        break;
      case "button":
        add(node.label);
        if (node.handler.kind === "locale") switches.push(node.handler.locale);
        break;
      case "form":
        add(node.title);
        add(node.submitLabel);
        for (const field of node.fields) {
          add(field.label);
          add(field.placeholder);
        }
        break;
      case "repeat":
        add(node.retryLabel);
        nested(node.children);
        nested(node.loading);
        nested(node.empty);
        nested(node.error);
        break;
      case "slot":
        nested(node.fallback);
        break;
      case "componentInstance":
        // A literal handed to a `text` prop is authored text like any other.
        for (const binding of node.bindings) {
          if (textProps.get(node.componentId)?.has(binding.prop) && binding.value.kind === "literal" && typeof binding.value.value === "string") {
            add(binding.value.value);
          }
        }
        nested(node.children);
        for (const slot of node.slots) nested(slot.children);
        break;
      case "conditional":
        nested(node.children);
        nested(node.alternate);
        break;
      case "stack":
      case "grid":
      case "split":
      case "overlay":
      case "scroll":
      case "gesture":
        nested(node.children);
        break;
      case "input":
        add(node.label);
        add(node.placeholder);
        break;
      case "asset":
        break;
    }
  }
}

function statementText(statements: MutationStatements, add: (text: string | undefined) => void): void {
  for (const statement of statements) {
    if (statement.kind === "assert") add(statement.message);
    if (statement.kind === "if") {
      statementText(statement.then, add);
      statementText(statement.otherwise, add);
    }
  }
}

/** Every piece of text a person can read, with where it is written. */
export function collectTranslatableText(ir: ApplicationIr): { texts: TranslatableText[]; localeSwitches: string[] } {
  const owners = new Map<string, Set<string>>();
  const localeSwitches: string[] = [];
  const textProps = textPropsByComponent(ir);
  const collector = (owner: string) => (text: string | undefined): void => {
    // Text with no letters (an icon, a separator, a number) reads the same everywhere.
    if (text === undefined || !/\p{L}/u.test(text)) return;
    const known = owners.get(text) ?? new Set<string>();
    known.add(owner);
    owners.set(text, known);
  };
  for (const node of ir.nodes) {
    if (node.kind === "view") {
      const add = collector(`view ${node.name}`);
      add(node.title);
      renderText(node.renderTree, add, localeSwitches, textProps);
    } else if (node.kind === "component") {
      renderText(node.renderTree, collector(`component ${node.name}`), localeSwitches, textProps);
    } else if (node.kind === "mutation") {
      statementText(node.statements, collector(`mutation ${node.name}`));
    } else if (node.kind === "invariant") {
      collector(`invariant ${node.name}`)(node.message);
    } else if (node.kind === "designAsset") {
      collector(`designAsset ${node.name}`)(node.alt);
    }
  }
  for (const edge of ir.edges) {
    if (edge.kind === "routes") collector(`route ${edge.name}`)(edge.label);
  }
  return {
    texts: [...owners].map(([text, where]) => ({ text, owners: [...where].sort() })),
    localeSwitches,
  };
}

/** The declared languages and their messages, or undefined for a single-language app. */
export function applicationLocalization(ir: ApplicationIr): ApplicationLocalization | undefined {
  const localization = ir.nodes.find(
    (node): node is Extract<Node, { kind: "localization" }> => node.kind === "localization",
  );
  if (!localization) return undefined;
  const messages: Record<string, Record<string, string>> = {};
  for (const node of ir.nodes) {
    if (node.kind !== "translation") continue;
    messages[node.locale] = Object.fromEntries(node.entries.map((entry) => [entry.source, entry.target]));
  }
  return { defaultLocale: localization.defaultLocale, locales: [...localization.locales], messages };
}

/**
 * Everything that would leave a person reading the wrong language: text with
 * no translation, a translation of text that no longer exists, a language
 * nobody declared.
 */
export function translationProblems(ir: ApplicationIr): TranslationProblem[] {
  const problems: TranslationProblem[] = [];
  const localizations = ir.nodes.filter(
    (node): node is Extract<Node, { kind: "localization" }> => node.kind === "localization",
  );
  const translations = ir.nodes.filter(
    (node): node is Extract<Node, { kind: "translation" }> => node.kind === "translation",
  );
  const { texts, localeSwitches } = collectTranslatableText(ir);
  const localization = localizations[0];
  if (!localization) {
    for (const translation of translations) problems.push({
      code: "TRANSLATION_WITHOUT_LOCALIZATION",
      message: `Translation ${translation.name} has no localization to belong to; declare the app's locales first`,
      targetId: translation.id,
    });
    if (localeSwitches.length > 0) problems.push({
      code: "UNKNOWN_LOCALE_SWITCH",
      message: `A button switches to locale "${localeSwitches[0]}", but the application declares no localization`,
    });
    return problems;
  }
  if (localizations.length > 1) problems.push({
    code: "DUPLICATE_LOCALIZATION",
    message: `An application has one localization; found ${localizations.map((node) => node.name).join(" and ")}`,
    targetId: localizations[1]!.id,
  });
  for (const locale of new Set([localization.defaultLocale, ...localization.locales])) {
    if (!localePattern.test(locale)) problems.push({
      code: "INVALID_LOCALE",
      message: `"${locale}" is not a locale; write a language with an optional region, such as "en" or "pt-BR"`,
      targetId: localization.id,
    });
  }
  if (!localization.locales.includes(localization.defaultLocale)) problems.push({
    code: "DEFAULT_LOCALE_NOT_LISTED",
    message: `Localization ${localization.name} defaults to "${localization.defaultLocale}", which is not among its locales`,
    targetId: localization.id,
  });
  for (const locale of new Set(localeSwitches)) {
    if (!localization.locales.includes(locale)) problems.push({
      code: "UNKNOWN_LOCALE_SWITCH",
      message: `A button switches to locale "${locale}", which localization ${localization.name} does not list`,
      targetId: localization.id,
    });
  }
  const byLocale = new Map<string, Extract<Node, { kind: "translation" }>>();
  for (const translation of translations) {
    if (translation.locale === localization.defaultLocale) {
      problems.push({
        code: "TRANSLATION_FOR_DEFAULT_LOCALE",
        message: `Translation ${translation.name} is for "${translation.locale}", the default locale; its text is what the screens already say`,
        targetId: translation.id,
      });
      continue;
    }
    if (!localization.locales.includes(translation.locale)) {
      problems.push({
        code: "UNKNOWN_TRANSLATION_LOCALE",
        message: `Translation ${translation.name} is for "${translation.locale}", which localization ${localization.name} does not list`,
        targetId: translation.id,
      });
      continue;
    }
    const earlier = byLocale.get(translation.locale);
    if (earlier) {
      problems.push({
        code: "DUPLICATE_TRANSLATION_LOCALE",
        message: `Translations ${earlier.name} and ${translation.name} are both for "${translation.locale}"`,
        targetId: translation.id,
      });
      continue;
    }
    byLocale.set(translation.locale, translation);
  }
  const used = new Map(texts.map((entry) => [entry.text, entry]));
  for (const locale of localization.locales) {
    if (locale === localization.defaultLocale) continue;
    const translation = byLocale.get(locale);
    const translated = new Set<string>();
    for (const entry of translation?.entries ?? []) {
      if (translated.has(entry.source)) problems.push({
        code: "DUPLICATE_TRANSLATION",
        message: `Translation ${translation!.name} translates ${JSON.stringify(entry.source)} more than once`,
        targetId: translation!.id,
      });
      translated.add(entry.source);
      if (!used.has(entry.source)) problems.push({
        code: "UNUSED_TRANSLATION",
        message: `Translation ${translation!.name} translates ${JSON.stringify(entry.source)}, but no screen, message or label says that`,
        targetId: translation!.id,
      });
    }
    for (const entry of texts) {
      if (!translated.has(entry.text)) problems.push({
        code: "MISSING_TRANSLATION",
        message: `${JSON.stringify(entry.text)} (${entry.owners.join(", ")}) has no "${locale}" translation`,
        ...(translation ? { targetId: translation.id } : { targetId: localization.id }),
      });
    }
  }
  return problems;
}

// ── The `text` type ──────────────────────────────────────────────────────────

const childLists = ["children", "loading", "empty", "error", "fallback", "alternate"] as const;

function isDirectProp(expression: Expression, props: ReadonlySet<string>): string | undefined {
  return expression.kind === "path" && expression.target.kind === "prop" && expression.segments.length === 0 && props.has(expression.root)
    ? expression.root
    : undefined;
}

/** Every `text` prop an expression reads, however deep. */
function textPropsRead(value: unknown, props: ReadonlySet<string>, found: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) textPropsRead(item, props, found);
  } else if (value !== null && typeof value === "object") {
    const candidate = value as { kind?: unknown; root?: unknown; target?: { kind?: unknown } };
    if (candidate.kind === "path" && candidate.target?.kind === "prop" && typeof candidate.root === "string" && props.has(candidate.root)) {
      found.add(candidate.root);
    }
    for (const nested of Object.values(value)) textPropsRead(nested, props, found);
  }
  return found;
}

function containsAuthoredText(expression: Expression): boolean {
  if (expression.kind === "literal") return hasLetters(expression.value);
  if (expression.kind === "conditional") {
    return containsAuthoredText(expression.whenTrue) || containsAuthoredText(expression.whenFalse);
  }
  return false;
}

/**
 * Translatability is a type. `text` is words for a person: it may be shown,
 * and handed on to another `text` prop, and nothing else, because a translated
 * value that reaches a comparison or a database changes what the program does
 * depending on the reader's language.
 */
export function textTypeProblems(ir: ApplicationIr): TranslationProblem[] {
  const problems: TranslationProblem[] = [];
  const components = new Map(ir.nodes
    .filter((node): node is ComponentNode => node.kind === "component")
    .map((component) => [component.id, component]));
  const textProps = textPropsByComponent(ir);
  const localized = ir.nodes.some((node) => node.kind === "localization");

  // 1. `text` belongs to component props and nowhere else.
  const mentionsText = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(mentionsText);
    if (value === null || typeof value !== "object") return false;
    const candidate = value as { kind?: unknown; name?: unknown };
    if (candidate.kind === "primitive" && candidate.name === "text") return true;
    return Object.values(value).some(mentionsText);
  };
  for (const node of ir.nodes) {
    const { props: _props, ...rest } = node as Node & { props?: unknown };
    if (mentionsText(node.kind === "component" ? rest : node)) problems.push({
      code: "TEXT_TYPE_OUTSIDE_COMPONENT",
      message: `${node.kind} ${node.name} uses the text type, which is only for component props; data that is stored, queried or sent is a string`,
      targetId: node.id,
    });
  }

  // Props a component shows directly, so a literal handed to them is something a person reads.
  const shown = new Map<string, Set<string>>([...components.keys()].map((id) => [id, new Set<string>()]));
  const collectShown = (component: ComponentNode): boolean => {
    const names = new Set(component.props.map((prop) => prop.name));
    const mine = shown.get(component.id)!;
    const before = mine.size;
    const visit = (tree: readonly RenderNode[]): void => {
      for (const node of tree) {
        if (node.kind === "text") {
          const prop = isDirectProp(node.value, names);
          if (prop) mine.add(prop);
        } else if (node.kind === "image") {
          const prop = isDirectProp(node.alt, names);
          if (prop) mine.add(prop);
        } else if (node.kind === "componentInstance") {
          for (const binding of node.bindings) {
            const prop = isDirectProp(binding.value, names);
            if (prop && (textProps.get(node.componentId)?.has(binding.prop) || shown.get(node.componentId)?.has(binding.prop))) mine.add(prop);
          }
          for (const slot of node.slots) visit(slot.children);
        }
        for (const key of childLists) {
          const nested = (node as Record<string, unknown>)[key];
          if (Array.isArray(nested)) visit(nested as RenderNode[]);
        }
      }
    };
    visit(component.renderTree);
    return mine.size !== before;
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const component of components.values()) changed = collectShown(component) || changed;
  }

  const check = (ownerKind: "view" | "component", owner: { id: string; name: string }, tree: readonly RenderNode[], ownText: ReadonlySet<string>): void => {
    const where = `${ownerKind} ${owner.name}`;
    const usedAsData = (value: unknown, doing: string): void => {
      for (const prop of textPropsRead(value, ownText)) problems.push({
        code: "TEXT_USED_AS_DATA",
        message: `${where} ${doing} with text prop ${prop}; text is translated, so it can only be shown. Pass data as a string`,
        targetId: owner.id,
      });
    };
    const visit = (nodes: readonly RenderNode[]): void => {
      for (const node of nodes) {
        const record = node as Record<string, unknown>;
        const display = new Set<string>([...childLists, "slots", "bindings", "kind"]);
        if (node.kind === "text") {
          if (isDirectProp(node.value, ownText) === undefined) usedAsData(node.value, "computes");
          display.add("value");
        } else if (node.kind === "image") {
          if (isDirectProp(node.alt, ownText) === undefined) usedAsData(node.alt, "computes");
          display.add("alt");
        } else if (node.kind === "componentInstance") {
          const target = components.get(node.componentId);
          const targetText = textProps.get(node.componentId) ?? new Set<string>();
          for (const binding of node.bindings) {
            const toText = targetText.has(binding.prop);
            const direct = isDirectProp(binding.value, ownText);
            if (toText) {
              // 2a. A text prop takes one piece of text, or data to show as given.
              if (binding.value.kind !== "literal" && containsAuthoredText(binding.value)) problems.push({
                code: "TEXT_LITERAL_IN_EXPRESSION",
                message: `${where} binds text prop ${binding.prop} of ${target?.name ?? node.componentId} to an expression with text inside it; bind one piece of text, and choose between texts with when`,
                targetId: owner.id,
              });
              if (direct === undefined) usedAsData(binding.value, "computes");
            } else {
              // 2b. Text never becomes data on the way down.
              if (direct !== undefined) problems.push({
                code: "TEXT_PASSED_AS_DATA",
                message: `${where} passes text prop ${direct} to ${target?.name ?? node.componentId}.${binding.prop}, which is not text; declare that prop as text`,
                targetId: owner.id,
              });
              else usedAsData(binding.value, "computes");
              // 3. Words a person reads, handed to a prop that is shown as data.
              if (localized && binding.value.kind === "literal" && hasLetters(binding.value.value) && shown.get(node.componentId)?.has(binding.prop)) problems.push({
                code: "UNTRANSLATABLE_PROP_TEXT",
                message: `${where} hands ${JSON.stringify(binding.value.value)} to ${target?.name ?? node.componentId}.${binding.prop}, which shows it but is not text, so it would never be translated; declare ${binding.prop} as text`,
                targetId: owner.id,
              });
            }
          }
          for (const slot of node.slots) visit(slot.children);
        }
        // Everything else a node holds is logic: conditions, arguments, sources.
        for (const [key, value] of Object.entries(record)) {
          if (!display.has(key)) usedAsData(value, "computes or acts");
        }
        for (const key of childLists) {
          const nested = record[key];
          if (Array.isArray(nested)) visit(nested as RenderNode[]);
        }
      }
    };
    visit(tree);
  };
  for (const node of ir.nodes) {
    if (node.kind === "component") check("component", node, node.renderTree, textProps.get(node.id) ?? new Set());
    if (node.kind === "view") check("view", node, node.renderTree, new Set());
  }
  // One message per distinct problem, however many nodes repeat it.
  const seen = new Set<string>();
  return problems.filter((problem) => !seen.has(problem.message) && Boolean(seen.add(problem.message)));
}
