/**
 * Monaco source panel. Every language feature is computed from the compiler's
 * WorkspaceModel through `language-support.ts`; this file only binds those pure
 * functions to Monaco and keeps the editor text in sync with the store.
 */
import * as monaco from "./monaco-platform.js";
import type { WorkspaceSpan } from "@slopmissle/dsl";
import {
  completionSuggestions,
  diagnosticMarkers,
  definitionAt,
  formatSource,
  hoverAt,
  languageKeywords,
  referencesAt,
} from "./language-support.js";
import { ownerDeclaration, selectionAtOffset, type StudioStore } from "./store.js";

export interface EditorPanel {
  reveal(span: WorkspaceSpan | undefined): void;
  focus(): void;
  dispose(): void;
}

export function registerSlopmissleLanguage(store: StudioStore): monaco.IDisposable[] {
  monaco.languages.register({ id: "slopmissle" });
  const keywordPattern = new RegExp(`\\b(${languageKeywords.join("|")})\\b`);
  return [
    monaco.languages.setMonarchTokensProvider("slopmissle", {
      tokenizer: {
        root: [
          [keywordPattern, "keyword"],
          [/"(?:[^"\\]|\\.)*"/, "string"],
          [/\b\d+(?:\.\d+)?\b/, "number"],
          [/\/\/.*$/, "comment"],
          [/[A-Z][\w$]*/, "type.identifier"],
        ],
      },
    }),
    monaco.languages.registerCompletionItemProvider("slopmissle", {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
        return {
          suggestions: completionSuggestions(store.getState().model).map((suggestion) => ({
            label: suggestion.label,
            insertText: suggestion.insertText,
            kind: suggestion.kind === "keyword" ? monaco.languages.CompletionItemKind.Keyword : monaco.languages.CompletionItemKind.Reference,
            ...(suggestion.detail === undefined ? {} : { detail: suggestion.detail }),
            range,
          })),
        };
      },
    }),
    monaco.languages.registerHoverProvider("slopmissle", {
      provideHover: (model, position) => {
        const hover = hoverAt(store.getState().model, model.getOffsetAt(position));
        return hover ? { contents: [{ value: hover.title }, { value: hover.detail }] } : null;
      },
    }),
    monaco.languages.registerDefinitionProvider("slopmissle", {
      provideDefinition: (model, position) => {
        const span = definitionAt(store.getState().model, model.getOffsetAt(position));
        return span ? { uri: model.uri, range: spanRange(model, span) } : null;
      },
    }),
    monaco.languages.registerReferenceProvider("slopmissle", {
      provideReferences: (model, position) =>
        referencesAt(store.getState().model, model.getOffsetAt(position)).map((span) => ({ uri: model.uri, range: spanRange(model, span) })),
    }),
    monaco.languages.registerDocumentFormattingEditProvider("slopmissle", {
      provideDocumentFormattingEdits: (model) => [{ range: model.getFullModelRange(), text: formatSource(model.getLinesContent()) }],
    }),
  ];
}

function spanRange(model: monaco.editor.ITextModel, span: WorkspaceSpan): monaco.Range {
  const start = model.getPositionAt(span.start);
  const end = model.getPositionAt(span.end);
  return new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column);
}

export function mountEditor(store: StudioStore, container: HTMLElement, elements: { version: HTMLElement; fileName: HTMLElement; diagnosticCount: HTMLElement; diagnosticList: HTMLElement }): EditorPanel {
  const providers = registerSlopmissleLanguage(store);
  const editor = monaco.editor.create(container, {
    value: store.getState().source,
    language: "slopmissle",
    theme: "vs-dark",
    automaticLayout: true,
    minimap: { enabled: false },
    fontSize: 12,
    lineHeight: 19,
    wordWrap: "on",
    scrollBeyondLastLine: false,
    padding: { top: 12 },
  });
  let applyingStoreSource = false;

  const changeListener = editor.onDidChangeModelContent(() => {
    if (applyingStoreSource) return;
    store.dispatch({ type: "sourceEdited", source: editor.getValue() });
  });
  const cursorListener = editor.onDidChangeCursorPosition((event) => {
    const model = editor.getModel();
    if (!model) return;
    const stableId = selectionAtOffset(store.getState().model, model.getOffsetAt(event.position));
    if (stableId && stableId !== store.getState().selection.stableId) store.dispatch({ type: "select", stableId, origin: "source" });
  });

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.source !== previous.source && editor.getValue() !== state.source) {
      const position = editor.getPosition();
      applyingStoreSource = true;
      editor.setValue(state.source);
      applyingStoreSource = false;
      if (position) editor.setPosition(position);
    }
    if (state.sourceVersion !== previous.sourceVersion) elements.version.textContent = `v${state.sourceVersion}`;
    if (state.fileName !== previous.fileName) elements.fileName.textContent = state.fileName;
    if (state.diagnostics !== previous.diagnostics) renderDiagnostics(state.diagnostics);
  });

  function renderDiagnostics(diagnostics: StudioStoreDiagnostics): void {
    elements.diagnosticCount.textContent = String(diagnostics.length);
    const model = editor.getModel();
    if (model) monaco.editor.setModelMarkers(model, "slopmissle-compiler", diagnosticMarkers(diagnostics).map((marker) => ({ ...marker, severity: monaco.MarkerSeverity.Error })));
    elements.diagnosticList.replaceChildren();
    if (!diagnostics.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No compiler diagnostics.";
      elements.diagnosticList.append(empty);
      return;
    }
    for (const diagnostic of diagnostics) {
      const button = document.createElement("button");
      button.className = "diagnostic-item";
      button.textContent = `${diagnostic.code} · ${diagnostic.message}`;
      button.onclick = () => {
        if (diagnostic.line) editor.setPosition({ lineNumber: diagnostic.line, column: diagnostic.column ?? 1 });
        editor.focus();
      };
      elements.diagnosticList.append(button);
    }
  }

  return {
    reveal(span) {
      const model = editor.getModel();
      if (!span || !model) return;
      const range = spanRange(model, span);
      editor.setSelection(range);
      editor.revealLineInCenter(range.startLineNumber);
      editor.focus();
    },
    focus: () => editor.focus(),
    dispose() {
      unsubscribe();
      changeListener.dispose();
      cursorListener.dispose();
      for (const provider of providers) provider.dispose();
      editor.dispose();
    },
  };
}

type StudioStoreDiagnostics = ReturnType<StudioStore["getState"]>["diagnostics"];

/** Source span to reveal for the current selection: the render node, else its declaration. */
export function revealSpan(store: StudioStore): WorkspaceSpan | undefined {
  const state = store.getState();
  const stableId = state.selection.stableId;
  if (!stableId) return undefined;
  for (const declaration of state.model.declarations) {
    if (declaration.stableId === stableId || declaration.id === stableId) return declaration.span;
  }
  const owner = ownerDeclaration(state.model, stableId);
  if (!owner) return undefined;
  let found: WorkspaceSpan | undefined;
  const walk = (nodes: typeof owner.ui): void => {
    for (const node of nodes) {
      if (node.stableId === stableId) found = node.span;
      walk(node.children);
    }
  };
  walk(owner.ui);
  return found ?? owner.span;
}
