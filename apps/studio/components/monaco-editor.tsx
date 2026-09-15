"use client";

import { useRef } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import type * as MonacoApi from "monaco-editor";
import { slopKeywords, slopTypes } from "@/lib/vocabulary.generated";

/**
 * Monaco, with its vocabulary taken from the grammar.
 *
 * `monaco-languageclient` needs the whole @codingame/monaco-vscode-api service
 * layer and its own editor build; mixed with plain monaco-editor it silently
 * does nothing, which is what left the file uncoloured. The grammar is still
 * the authority here - every keyword below is generated from the .langium file
 * by `pnpm vocabulary:generate`, never maintained by hand.
 */
const LANGUAGE_ID = "slopmissle";

function register(monaco: typeof MonacoApi): void {
  if (monaco.languages.getLanguages().some((language) => language.id === LANGUAGE_ID)) return;

  monaco.languages.register({ id: LANGUAGE_ID, extensions: [".slop"], aliases: ["Slopmissle", "slop"] });

  monaco.languages.setLanguageConfiguration(LANGUAGE_ID, {
    comments: { lineComment: "//" },
    brackets: [["{", "}"], ["[", "]"], ["(", ")"]],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: '"', close: '"' },
    ],
  });

  monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, {
    defaultToken: "",
    keywords: [...slopKeywords],
    typeKeywords: [...slopTypes],
    tokenizer: {
      root: [
        [/\/\/.*$/, "comment"],
        // An identity is the one string that is structural rather than content.
        [/"[^"\\]*(?:\\.[^"\\]*)*"/, "string"],
        [/\b\d+(\.\d+)?\b/, "number"],
        // A capitalised word is a declaration name or a reference to one.
        [/\b[A-Z][\w$]*/, "type.identifier"],
        [/\b[a-zA-Z_][\w$]*\b/, {
          cases: { "@typeKeywords": "keyword.type", "@keywords": "keyword", "@default": "identifier" },
        }],
        [/[{}()[\]]/, "@brackets"],
        [/[<>=!+\-*/%]+/, "operator"],
      ],
    },
  });

  // Names already in the file, so completion offers what exists rather than
  // inviting someone to invent a reference.
  monaco.languages.registerCompletionItemProvider(LANGUAGE_ID, {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const declared = new Set<string>();
      for (const match of model.getValue().matchAll(/^\s*[a-z][\w]*\s+([A-Z][\w]*)/gm)) {
        if (match[1]) declared.add(match[1]);
      }
      return {
        suggestions: [
          ...slopKeywords.map((keyword) => ({
            label: keyword,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: keyword,
            range,
          })),
          ...[...declared].map((name) => ({
            label: name,
            kind: monaco.languages.CompletionItemKind.Class,
            insertText: name,
            detail: "declared in this file",
            range,
          })),
        ],
      };
    },
  });
}

interface Props {
  value: string;
  onChange: (next: string) => void;
  readOnly: boolean;
  onMount?: ((editor: MonacoApi.editor.IStandaloneCodeEditor) => void) | undefined;
  /** Compile diagnostics, shown as markers in the gutter and under the text. */
  diagnostics?: Array<{ message: string; line?: number | undefined; column?: number | undefined }> | undefined;
}

export function MonacoSlopEditor({ value, onChange, readOnly, onMount, diagnostics }: Props) {
  const monacoRef = useRef<typeof MonacoApi | null>(null);
  const editorRef = useRef<MonacoApi.editor.IStandaloneCodeEditor | null>(null);

  const handleMount: OnMount = (editor, monaco) => {
    monacoRef.current = monaco;
    editorRef.current = editor;
    register(monaco);
    monaco.editor.setModelLanguage(editor.getModel()!, LANGUAGE_ID);
    onMount?.(editor);
  };

  // Diagnostics come from the compiler, which is the only thing that can tell
  // you whether the source is valid.
  const monaco = monacoRef.current;
  const editor = editorRef.current;
  if (monaco && editor) {
    const model = editor.getModel();
    if (model) {
      monaco.editor.setModelMarkers(model, "slopmissle", (diagnostics ?? []).map((diagnostic) => ({
        severity: monaco.MarkerSeverity.Error,
        message: diagnostic.message,
        startLineNumber: diagnostic.line ?? 1,
        endLineNumber: diagnostic.line ?? 1,
        startColumn: diagnostic.column ?? 1,
        endColumn: (diagnostic.column ?? 1) + 40,
      })));
    }
  }

  return (
    <Editor
      height="100%"
      language={LANGUAGE_ID}
      value={value}
      onChange={(next) => onChange(next ?? "")}
      onMount={handleMount}
      theme="vs-dark"
      options={{
        readOnly,
        automaticLayout: true,
        minimap: { enabled: false },
        fontSize: 12.5,
        lineHeight: 1.7,
        fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace",
        scrollBeyondLastLine: false,
        padding: { top: 12, bottom: 12 },
        tabSize: 2,
      }}
    />
  );
}
