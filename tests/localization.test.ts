import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { collectTranslatableText, translationProblems } from "@slopmissle/ir";
import { lowerToUi } from "@slopmissle/ui";
import { createRuntimeReactiveViewModel } from "@slopmissle/runtime";

const portuguese = `
  "Notes": "Notas"
  "Your notes": "Suas notas"
  "Nothing yet": "Nada ainda"
  "Try again": "Tentar de novo"
  "New note": "Nova nota"
  "Text": "Texto"
  "Buy milk": "Comprar leite"
  "Save": "Salvar"
  "Write something first": "Escreva algo primeiro"
  "Português": "Português"
  "Tip": "Dica"
  "Shown inside the card": "Mostrado dentro do cartão"
`;

const app = (options: { localization?: string; translations?: string; extra?: string } = {}) => `app Notes
entity Note { body: string required  cents: integer required  createdAt: timestamp required }
persistence Store { stores Note consistency transactional }
outbox Events { using Store retries 2 backoff fixed }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken SlotSpace { role "slot.spacing" category spacing light 0 dark 0 }
designToken Panel { role "component.background" category color light "#ffffff" dark "#222222" }
designToken PanelInk { role "component.foreground" category color light "#111111" dark "#eeeeee" }
designToken PanelRound { role "component.radius" category radius light 18 dark 18 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
${options.localization ?? `localization Languages { default "en" locales "en", "pt-BR" }`}
${options.translations ?? `translation Portuguese for "pt-BR" {${portuguese}}`}
query Notes(limit: integer = 10, offset: integer = 0): page<object { id: string  body: string  cents: integer  createdAt: timestamp }> {
  from Note as note
  limit limit
  offset offset
  select { id: note.id  body: note.body  cents: note.cents  createdAt: note.createdAt }
}
event NoteAdded { id: string required }
subscription NoteFeed { on NoteAdded }
serverState NoteList { query Notes refreshOn NoteFeed }
mutation AddNote(body: string): string {
  transaction {
    assert body != "" message "Write something first"
    let note = create Note { body: body cents: 1250 createdAt: now() }
    emit NoteAdded { id: note.id }
    return note.id
  }
}
action WriteNote { invokes AddNote }
component Card {
  accepts slot footer
  stack vertical {
    stack vertical {
      text "Tip"
      slot footer
    }
  }
}
view Home {
  title "Notes"
  data NoteList
  stack vertical {
    text "Your notes"
    instance Card as tip {
      fill footer { text "Shown inside the card" }
    }
    button "Português" { locale "pt-BR" }
    repeat note in data.items {
      stack vertical {
        text note.body
        text note.cents format money currency "BRL"
        text note.createdAt format datetime
      }
    } empty {
      text "Nothing yet"
    } error retry "Try again" {
      text "…"
    }
    form NewNote title "New note" dispatch WriteNote {
      field body: string required label "Text" placeholder "Buy milk"
      submit "Save"
    }
  }
}
${options.extra ?? ""}
`;

const texts = (value: unknown, out: unknown[] = []): unknown[] => {
  if (Array.isArray(value)) value.forEach((item) => texts(item, out));
  else if (value !== null && typeof value === "object") {
    const node = value as Record<string, unknown>;
    if (node.kind === "text") out.push(node.value);
    if (node.kind === "button") out.push(node.label);
    if (node.kind === "form") out.push(node.title, node.submitLabel, ...(node.fields as Array<{ label: string; placeholder?: string }>).flatMap((field) => [field.label, field.placeholder]));
    Object.values(node).forEach((item) => texts(item, out));
  }
  return out;
};

describe("localization in the language", () => {
  it("collects every authored string a person can read, and no data", () => {
    const { texts: found, localeSwitches } = collectTranslatableText(compile(app()));
    expect(found.map((entry) => entry.text).sort()).toEqual([
      "Buy milk", "New note", "Notes", "Nothing yet", "Português", "Save", "Shown inside the card",
      "Text", "Tip", "Try again", "Write something first", "Your notes",
    ]);
    expect(found.find((entry) => entry.text === "Write something first")!.owners).toEqual(["mutation AddNote"]);
    // "…" has no letters: it reads the same in every language.
    expect(localeSwitches).toEqual(["pt-BR"]);
  });

  it("compiles when every declared language is complete", () => {
    expect(translationProblems(compile(app()))).toEqual([]);
    expect(lowerToUi(compile(app())).localization).toMatchObject({
      defaultLocale: "en",
      locales: ["en", "pt-BR"],
      messages: { "pt-BR": { "Your notes": "Suas notas", Save: "Salvar" } },
    });
  });

  it("leaves single-language applications alone", () => {
    const single = compile(app({ localization: "", translations: "", extra: "" }).replace('button "Português" { locale "pt-BR" }', ""));
    expect(translationProblems(single)).toEqual([]);
    expect(lowerToUi(single).localization).toBeUndefined();
  });

  it("names each string a language is missing, and where it is written", () => {
    const incomplete = portuguese.replace('  "Save": "Salvar"\n', "").replace('  "Write something first": "Escreva algo primeiro"\n', "");
    expect(() => compile(app({ translations: `translation Portuguese for "pt-BR" {${incomplete}}` }))).toThrow(
      'MISSING_TRANSLATION: "Write something first" (mutation AddNote) has no "pt-BR" translation',
    );
    expect(() => compile(app({ translations: `translation Portuguese for "pt-BR" {${incomplete}}` }))).toThrow(
      '"Save" (view Home) has no "pt-BR" translation',
    );
    expect(() => compile(app({ translations: "" }))).toThrow("MISSING_TRANSLATION");
  });

  it("rejects translations that can only be mistakes", () => {
    const withEntry = (entry: string) => app({ translations: `translation Portuguese for "pt-BR" {${portuguese}${entry}}` });
    expect(() => compile(withEntry(`"Sav": "Salvar"`))).toThrow('UNUSED_TRANSLATION: Translation Portuguese translates "Sav"');
    expect(() => compile(withEntry(`"Save": "Guardar"`))).toThrow("DUPLICATE_TRANSLATION");
    expect(() => compile(app({ extra: `translation French for "fr" { "Save": "Enregistrer" }` }))).toThrow("UNKNOWN_TRANSLATION_LOCALE");
    expect(() => compile(app({ extra: `translation English for "en" { "Save": "Save" }` }))).toThrow("TRANSLATION_FOR_DEFAULT_LOCALE");
    expect(() => compile(app({ extra: `translation Again for "pt-BR" {${portuguese}}` }))).toThrow("DUPLICATE_TRANSLATION_LOCALE");
    expect(() => compile(app({ localization: "" }))).toThrow("TRANSLATION_WITHOUT_LOCALIZATION");
    expect(() => compile(app({ localization: "", translations: "" }))).toThrow("UNKNOWN_LOCALE_SWITCH");
  });

  it("rejects languages that are not declared properly", () => {
    expect(() => compile(app({ localization: `localization Languages { default "en" locales "en", "portuguese" }`, translations: "" })))
      .toThrow('INVALID_LOCALE: "portuguese" is not a locale');
    expect(() => compile(app({ localization: `localization Languages { default "de" locales "en", "pt-BR" }` })))
      .toThrow("DEFAULT_LOCALE_NOT_LISTED");
    expect(() => compile(app({ extra: `localization More { default "en" locales "en" }` }))).toThrow("DUPLICATE_LOCALIZATION");
    expect(() => compile(app().replace('{ locale "pt-BR" }', '{ locale "fr" }'))).toThrow('UNKNOWN_LOCALE_SWITCH: A button switches to locale "fr"');
  });
});

describe("localization at run time", () => {
  const ui = lowerToUi(compile(app()));
  const view = ui.surfaces.find((surface) => surface.kind === "view")!;
  const components = Object.fromEntries(
    ui.surfaces.filter((surface) => surface.kind === "component").map((surface) => [surface.id, surface.nodes]),
  );
  const data = { items: [{ id: "n1", body: "Save", cents: 1250, createdAt: "2026-11-20T14:04:00Z" }] };
  const render = (locale?: string) => {
    const messages = locale ? ui.localization!.messages[locale] ?? {} : {};
    const model = createRuntimeReactiveViewModel(view.nodes, {
      roots: { data, state: {} },
      components,
      ...(locale ? { locale, translate: (text: string) => messages[text] ?? text } : {}),
    });
    const tree = model.snapshot.tree;
    model.dispose();
    return tree;
  };

  it("shows authored text in the active language and data as stored", () => {
    const shown = texts(render("pt-BR"));
    expect(shown).toEqual(expect.arrayContaining([
      "Suas notas", "Dica", "Mostrado dentro do cartão", "Português", "Nova nota", "Texto", "Comprar leite", "Salvar",
    ]));
    // The note's body happens to read "Save", which is also a translated label. It is data.
    expect(shown).toContain("Save");
    expect(shown).not.toContain("Your notes");
    expect(texts(render())).toEqual(expect.arrayContaining(["Your notes", "Tip", "New note"]));
  });

  it("formats money and dates for the active language unless a text names its own", () => {
    const brazilian = texts(render("pt-BR")).filter((text): text is string => typeof text === "string");
    expect(brazilian).toContain(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(12.5));
    expect(brazilian).toContain(
      new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date("2026-11-20T14:04:00Z")),
    );
    const english = texts(render("en")).filter((text): text is string => typeof text === "string");
    expect(english).toContain(new Intl.NumberFormat("en", { style: "currency", currency: "BRL" }).format(12.5));
  });

  it("offers the language switch as a command of its own", () => {
    const buttons: Array<{ label: string; handler: { kind: string; locale?: string } }> = [];
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value !== null && typeof value === "object") {
        if ((value as { kind?: unknown }).kind === "button") buttons.push(value as never);
        Object.values(value).forEach(visit);
      }
    };
    visit(render("en"));
    expect(buttons.find((button) => button.handler.kind === "locale")).toMatchObject({
      label: "Português",
      handler: { kind: "locale", locale: "pt-BR" },
    });
  });

  it("fills a slot however deep the component nests it", () => {
    // The slot sits two stacks down inside Card; its fill used to be dropped.
    expect(texts(render())).toContain("Shown inside the card");
  });
});

describe("the text type", () => {
  const card = (options: { prop?: string; body?: string; bind?: string; extra?: string; translations?: string } = {}) => app({
    translations: options.translations ?? `translation Portuguese for "pt-BR" {${portuguese}  "Good morning": "Bom dia"\n}`,
    extra: `
component Banner(${options.prop ?? "headline: text"}) {
  stack vertical {
    ${options.body ?? "text headline"}
  }
}
view Welcome {
  title "Notes"
  data NoteList
  stack vertical {
    instance Banner as banner { ${options.bind ?? `bind headline to "Good morning"`} }
  }
}
${options.extra ?? ""}`,
  });

  it("collects a literal handed to a text prop and translates it when bound", () => {
    const ir = compile(card());
    expect(collectTranslatableText(ir).texts.find((entry) => entry.text === "Good morning")!.owners).toEqual(["view Welcome"]);
    const ui = lowerToUi(ir);
    const view = ui.surfaces.find((surface) => surface.name === "Welcome")!;
    const components = Object.fromEntries(
      ui.surfaces.filter((surface) => surface.kind === "component").map((surface) => [surface.id, surface.nodes]),
    );
    const messages = ui.localization!.messages["pt-BR"]!;
    const shown = (translate?: (text: string) => string) => {
      const model = createRuntimeReactiveViewModel(view.nodes, {
        roots: { data: { items: [] }, state: {} }, components, ...(translate ? { locale: "pt-BR", translate } : {}),
      });
      const found = texts(model.snapshot.tree);
      model.dispose();
      return found;
    };
    expect(shown()).toContain("Good morning");
    expect(shown((text) => messages[text] ?? text)).toContain("Bom dia");
  });

  it("requires a translation for it like any other authored text", () => {
    expect(() => compile(card({ translations: `translation Portuguese for "pt-BR" {${portuguese}}` })))
      .toThrow('MISSING_TRANSLATION: "Good morning" (view Welcome) has no "pt-BR" translation');
  });

  it("shows data handed to a text prop as stored", () => {
    const source = card().replace(
      `instance Banner as banner { bind headline to "Good morning" }`,
      `text "Good morning"
    repeat note in data.items {
      instance Banner as banner { bind headline to note.body }
    }`,
    );
    const ui = lowerToUi(compile(source));
    const view = ui.surfaces.find((surface) => surface.name === "Welcome")!;
    const components = Object.fromEntries(
      ui.surfaces.filter((surface) => surface.kind === "component").map((surface) => [surface.id, surface.nodes]),
    );
    const messages = ui.localization!.messages["pt-BR"]!;
    const model = createRuntimeReactiveViewModel(view.nodes, {
      // The stored body reads "Save", which is also a translated label.
      roots: { data: { items: [{ id: "n1", body: "Save", cents: 1, createdAt: "2026-11-20T14:04:00Z" }] }, state: {} },
      components,
      locale: "pt-BR",
      translate: (text: string) => messages[text] ?? text,
    });
    const shown = texts(model.snapshot.tree);
    model.dispose();
    expect(shown).toContain("Bom dia");
    expect(shown).toContain("Save");
    expect(shown).not.toContain("Salvar");
  });

  it("refuses words handed to a prop that shows them as data", () => {
    expect(() => compile(card({ prop: "headline: string" }))).toThrow(
      'UNTRANSLATABLE_PROP_TEXT: view Welcome hands "Good morning" to Banner.headline, which shows it but is not text, so it would never be translated; declare headline as text',
    );
    // With one language there is nothing to translate, so a string prop is fine.
    const single = card({ prop: "headline: string" })
      .replace(`localization Languages { default "en" locales "en", "pt-BR" }`, "")
      .replace(/translation Portuguese for "pt-BR" \{[\s\S]*?\n\}/, "")
      .replace('button "Português" { locale "pt-BR" }', "");
    expect(() => compile(single)).not.toThrow();
  });

  it("refuses text used as data inside a component", () => {
    expect(() => compile(card({ extra: `
query Find(search: string): many<object { id: string }> {
  from Note as note
  where note.body contains search
  select { id: note.id }
}
mutation Rename(body: string): string {
  transaction {
    emit NoteAdded { id: body }
    return body
  }
}
action RenameNote { invokes Rename }`, body: `text headline
    button "Save" { dispatch RenameNote(body: headline) }` })))
      // The general type checker gets there first: text is not assignable to string.
      .toThrow(/ACTION_ARGUMENT_TYPE_MISMATCH|TEXT_USED_AS_DATA/);
  });

  it("refuses choosing between texts inside one binding", () => {
    expect(() => compile(card({ bind: `bind headline to if data.items.count > 0 then "Good morning" else "Nothing yet"` })))
      .toThrow("TEXT_LITERAL_IN_EXPRESSION");
  });

  it("refuses the text type anywhere data lives", () => {
    expect(() => compile(card({ extra: `entity Label { caption: text required }` }))).toThrow("TEXT_TYPE_OUTSIDE_COMPONENT");
    expect(() => compile(card({ extra: `type Caption = text` }))).toThrow("TEXT_TYPE_OUTSIDE_COMPONENT");
  });
});
