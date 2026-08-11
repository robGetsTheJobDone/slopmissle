import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const server = spawn(process.execPath, ["dist/server.cjs", "--stdio"], {
  cwd: import.meta.dirname,
  stdio: ["pipe", "pipe", "pipe"],
});
let stderr = "";
let buffer = Buffer.alloc(0);
const received = [];
const waiters = new Set();

server.stderr.setEncoding("utf8");
server.stderr.on("data", (chunk) => { stderr += chunk; });

function dispatch(message) {
  received.push(message);
  for (const waiter of [...waiters]) {
    if (!waiter.predicate(message)) continue;
    waiters.delete(waiter);
    clearTimeout(waiter.timer);
    waiter.resolve(message);
  }
}

server.stdout.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) return;
    const header = buffer.subarray(0, headerEnd).toString("ascii");
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) throw new Error(`Language server emitted an invalid LSP header: ${header}`);
    const length = Number(match[1]);
    const bodyStart = headerEnd + 4;
    if (buffer.length < bodyStart + length) return;
    const body = buffer.subarray(bodyStart, bodyStart + length).toString("utf8");
    buffer = buffer.subarray(bodyStart + length);
    dispatch(JSON.parse(body));
  }
});

function send(message) {
  const body = Buffer.from(JSON.stringify(message));
  server.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
  server.stdin.write(body);
}

function waitFor(predicate, description, timeoutMs = 10_000) {
  const existing = received.find(predicate);
  if (existing) return Promise.resolve(existing);
  return new Promise((resolveMessage, reject) => {
    const waiter = {
      predicate,
      resolve: resolveMessage,
      timer: setTimeout(() => {
        waiters.delete(waiter);
        reject(new Error(`Timed out waiting for ${description}. stderr: ${stderr}`));
      }, timeoutMs),
    };
    waiters.add(waiter);
  });
}

function positionOf(text, needle, fromIndex = 0) {
  const offset = text.indexOf(needle, fromIndex);
  if (offset < 0) throw new Error(`Could not find ${JSON.stringify(needle)} in smoke document`);
  const prefix = text.slice(0, offset);
  const lines = prefix.split("\n");
  return { line: lines.length - 1, character: lines.at(-1).length };
}

function hasSymbol(symbols, name) {
  return Array.isArray(symbols) && symbols.some((symbol) => symbol.name === name || hasSymbol(symbol.children, name));
}

try {
  const rootUri = pathToFileURL(resolve(import.meta.dirname, "../..")).href;
  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      processId: process.pid,
      rootUri,
      capabilities: {
        workspace: { workspaceFolders: true },
        textDocument: {
          hover: { contentFormat: ["markdown", "plaintext"] },
          signatureHelp: { signatureInformation: { documentationFormat: ["markdown", "plaintext"], parameterInformation: { labelOffsetSupport: true } } },
          inlayHint: { dynamicRegistration: false },
          codeAction: { dynamicRegistration: false, codeActionLiteralSupport: { codeActionKind: { valueSet: ["refactor.rewrite"] } } },
          semanticTokens: {
            requests: { range: true, full: { delta: true } },
            tokenTypes: [
              "namespace", "type", "class", "enum", "interface", "struct", "typeParameter",
              "parameter", "variable", "property", "enumMember", "event", "function", "method",
              "macro", "label", "comment", "string", "keyword", "number", "regexp", "operator", "decorator",
            ],
            tokenModifiers: ["declaration", "definition", "readonly", "static", "deprecated", "abstract", "async", "modification", "documentation", "defaultLibrary"],
            formats: ["relative"],
          },
        },
      },
      workspaceFolders: [{ uri: rootUri, name: "Tryer" }],
    },
  });
  const initialized = await waitFor((message) => message.id === 1, "initialize response");
  if (initialized.error) throw new Error(`Initialize failed: ${JSON.stringify(initialized.error)}`);
  if (!initialized.result?.capabilities?.completionProvider) {
    throw new Error("Language server did not advertise completion support");
  }
  if (!initialized.result?.capabilities?.hoverProvider) {
    throw new Error("Language server did not advertise hover support");
  }
  if (!initialized.result?.capabilities?.semanticTokensProvider) {
    throw new Error("Language server did not advertise semantic token support");
  }
  if (!initialized.result?.capabilities?.signatureHelpProvider || !initialized.result?.capabilities?.inlayHintProvider || !initialized.result?.capabilities?.codeActionProvider) {
    throw new Error("Language server did not advertise signature-help, inlay-hint, and code-action support");
  }
  if (!initialized.result?.capabilities?.documentSymbolProvider || !initialized.result?.capabilities?.definitionProvider || !initialized.result?.capabilities?.referencesProvider || !initialized.result?.capabilities?.renameProvider) {
    throw new Error("Language server did not advertise symbol, definition, reference, and rename support");
  }
  if (!initialized.result?.capabilities?.documentFormattingProvider) {
    throw new Error("Language server did not advertise document formatting support");
  }
  send({ jsonrpc: "2.0", method: "initialized", params: {} });

  const flagshipPath = resolve(import.meta.dirname, "../../examples/private-club/app.slop");
  const flagshipDocumentUri = pathToFileURL(flagshipPath).href;
  const flagshipText = await readFile(flagshipPath, "utf8");
  send({
    jsonrpc: "2.0",
    method: "textDocument/didOpen",
    params: { textDocument: { uri: flagshipDocumentUri, languageId: "slopmissle", version: 1, text: flagshipText } },
  });
  const flagshipDiagnostics = await waitFor(
    (message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === flagshipDocumentUri,
    "flagship grammar diagnostics",
  );
  const flagshipErrors = flagshipDiagnostics.params.diagnostics.filter((diagnostic) => diagnostic.severity === 1);
  if (flagshipErrors.length > 0) {
    throw new Error(`Current Slopmissle grammar failed in the packaged language server: ${JSON.stringify(flagshipErrors)}`);
  }

  const documentUri = `${rootUri}/language-server-smoke.slop`;
  const text = "app Smoke\nentity User { name: }";
  send({
    jsonrpc: "2.0",
    method: "textDocument/didOpen",
    params: { textDocument: { uri: documentUri, languageId: "slopmissle", version: 1, text } },
  });
  const diagnostics = await waitFor(
    (message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === documentUri,
    "syntax diagnostics",
  );
  if (!Array.isArray(diagnostics.params.diagnostics) || diagnostics.params.diagnostics.length === 0) {
    throw new Error("Invalid Slopmissle document did not produce diagnostics");
  }

  send({
    jsonrpc: "2.0",
    id: 2,
    method: "textDocument/completion",
    params: { textDocument: { uri: documentUri }, position: { line: 1, character: 20 } },
  });
  const completion = await waitFor((message) => message.id === 2, "completion response");
  if (completion.error) throw new Error(`Completion failed: ${JSON.stringify(completion.error)}`);
  const items = Array.isArray(completion.result) ? completion.result : completion.result?.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Language server returned no completion items");
  }

  send({
    jsonrpc: "2.0",
    id: 3,
    method: "textDocument/semanticTokens/full",
    params: { textDocument: { uri: documentUri } },
  });
  const semanticTokens = await waitFor((message) => message.id === 3, "semantic token response");
  if (semanticTokens.error) throw new Error(`Semantic tokens failed: ${JSON.stringify(semanticTokens.error)}`);
  if (!Array.isArray(semanticTokens.result?.data) || semanticTokens.result.data.length === 0) {
    throw new Error("Language server returned no semantic tokens");
  }

  send({
    jsonrpc: "2.0",
    id: 4,
    method: "textDocument/hover",
    params: { textDocument: { uri: documentUri }, position: { line: 1, character: 8 } },
  });
  const hover = await waitFor((message) => message.id === 4, "hover response");
  if (hover.error) throw new Error(`Hover failed: ${JSON.stringify(hover.error)}`);
  if (!JSON.stringify(hover.result).toLowerCase().includes("entity")) {
    throw new Error(`Language server returned no entity hover hint: ${JSON.stringify(hover.result)}`);
  }

  const libraryDocumentUri = `${rootUri}/language-server-library-smoke.slop`;
  const libraryText = `app SignatureLibrary
type Amount = decimal
entity Invoice { amount: Amount required }
function Add(left: integer, right: decimal): decimal {
  return left + right
}`;
  send({
    jsonrpc: "2.0",
    method: "textDocument/didOpen",
    params: { textDocument: { uri: libraryDocumentUri, languageId: "slopmissle", version: 1, text: libraryText } },
  });
  await waitFor(
    (message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === libraryDocumentUri,
    "library document diagnostics",
  );

  send({ jsonrpc: "2.0", id: 5, method: "textDocument/documentSymbol", params: { textDocument: { uri: libraryDocumentUri } } });
  const symbols = await waitFor((message) => message.id === 5, "document-symbol response");
  if (symbols.error || !hasSymbol(symbols.result, "Add")) {
    throw new Error(`Language server returned invalid document symbols: ${JSON.stringify(symbols)}`);
  }

  const amountDefinition = positionOf(libraryText, "Amount");
  const amountReference = positionOf(libraryText, "Amount", libraryText.indexOf("Amount") + 1);
  send({ jsonrpc: "2.0", id: 6, method: "textDocument/definition", params: { textDocument: { uri: libraryDocumentUri }, position: amountReference } });
  const definition = await waitFor((message) => message.id === 6, "definition response");
  if (definition.error || !definition.result || JSON.stringify(definition.result).includes("null")) {
    throw new Error(`Language server returned invalid definition: ${JSON.stringify(definition)}`);
  }
  send({ jsonrpc: "2.0", id: 7, method: "textDocument/references", params: { textDocument: { uri: libraryDocumentUri }, position: amountDefinition, context: { includeDeclaration: true } } });
  const references = await waitFor((message) => message.id === 7, "references response");
  if (references.error || !Array.isArray(references.result) || references.result.length < 2) {
    throw new Error(`Language server returned invalid references: ${JSON.stringify(references)}`);
  }
  send({ jsonrpc: "2.0", id: 8, method: "textDocument/rename", params: { textDocument: { uri: libraryDocumentUri }, position: amountDefinition, newName: "TotalAmount" } });
  const rename = await waitFor((message) => message.id === 8, "rename response");
  if (rename.error || !JSON.stringify(rename.result).includes("TotalAmount")) {
    throw new Error(`Language server returned invalid rename edit: ${JSON.stringify(rename)}`);
  }

  const callDocumentUri = `${rootUri}/language-server-call-smoke.slop`;
  const callText = `app CallSmoke
function Use(): decimal {
  return Add(1, 2.5)
}`;
  send({
    jsonrpc: "2.0",
    method: "textDocument/didOpen",
    params: { textDocument: { uri: callDocumentUri, languageId: "slopmissle", version: 1, text: callText } },
  });
  await waitFor(
    (message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === callDocumentUri,
    "call document diagnostics",
  );
  send({
    jsonrpc: "2.0",
    id: 9,
    method: "textDocument/signatureHelp",
    params: { textDocument: { uri: callDocumentUri }, position: { line: 2, character: 17 } },
  });
  const signature = await waitFor((message) => message.id === 9, "signature-help response");
  if (signature.error || signature.result?.activeParameter !== 1 || !signature.result?.signatures?.[0]?.label?.includes("Add(left: integer, right: decimal)")) {
    throw new Error(`Language server returned invalid signature help: ${JSON.stringify(signature)}`);
  }
  send({
    jsonrpc: "2.0",
    id: 10,
    method: "textDocument/inlayHint",
    params: { textDocument: { uri: callDocumentUri }, range: { start: { line: 0, character: 0 }, end: { line: 3, character: 1 } } },
  });
  const inlayHints = await waitFor((message) => message.id === 10, "inlay-hint response");
  const hintLabels = Array.isArray(inlayHints.result) ? inlayHints.result.map((hint) => hint.label) : [];
  if (!hintLabels.includes("left:") || !hintLabels.includes("right:")) {
    throw new Error(`Language server returned invalid inlay hints: ${JSON.stringify(inlayHints)}`);
  }
  send({
    jsonrpc: "2.0",
    id: 11,
    method: "textDocument/codeAction",
    params: {
      textDocument: { uri: libraryDocumentUri },
      range: { start: { line: 3, character: 9 }, end: { line: 3, character: 12 } },
      context: { diagnostics: [] },
    },
  });
  const codeActions = await waitFor((message) => message.id === 11, "code-action response");
  if (!Array.isArray(codeActions.result) || !codeActions.result.some((action) => action.title === 'Add stable identity "function.add"')) {
    throw new Error(`Language server returned invalid code actions: ${JSON.stringify(codeActions)}`);
  }

  send({
    jsonrpc: "2.0",
    id: 13,
    method: "textDocument/codeAction",
    params: {
      textDocument: { uri: documentUri },
      range: diagnostics.params.diagnostics[0].range,
      context: { diagnostics: diagnostics.params.diagnostics },
    },
  });
  const quickFixes = await waitFor((message) => message.id === 13, "quick-fix response");
  if (!Array.isArray(quickFixes.result) || !quickFixes.result.some((action) => action.title === "Use string as the missing field type" && action.isPreferred === true)) {
    throw new Error(`Language server returned invalid quick fixes: ${JSON.stringify(quickFixes)}`);
  }

  const completionDocumentUri = `${rootUri}/language-server-completion-smoke.slop`;
  const completionText = "app CompletionSmoke\n";
  send({ jsonrpc: "2.0", method: "textDocument/didOpen", params: { textDocument: { uri: completionDocumentUri, languageId: "slopmissle", version: 1, text: completionText } } });
  await waitFor((message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === completionDocumentUri, "completion document diagnostics");
  send({ jsonrpc: "2.0", id: 14, method: "textDocument/completion", params: { textDocument: { uri: completionDocumentUri }, position: { line: 1, character: 0 } } });
  const declarationCompletion = await waitFor((message) => message.id === 14, "declaration completion response");
  const declarationItems = Array.isArray(declarationCompletion.result) ? declarationCompletion.result : declarationCompletion.result?.items;
  if (!Array.isArray(declarationItems) || !declarationItems.some((item) => item.label === "feature declaration" && item.insertTextFormat === 2)) {
    throw new Error(`Language server returned no feature declaration snippet: ${JSON.stringify(declarationCompletion)}`);
  }

  const formattingDocumentUri = `${rootUri}/language-server-formatting-smoke.slop`;
  const formattingText = "app FormattingSmoke\nfeature Checkout{type boolean default false rollout 100 percent key global whenUnavailable useDefault}";
  send({ jsonrpc: "2.0", method: "textDocument/didOpen", params: { textDocument: { uri: formattingDocumentUri, languageId: "slopmissle", version: 1, text: formattingText } } });
  await waitFor((message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === formattingDocumentUri, "formatting document diagnostics");
  send({ jsonrpc: "2.0", id: 15, method: "textDocument/formatting", params: { textDocument: { uri: formattingDocumentUri }, options: { tabSize: 2, insertSpaces: true } } });
  const formatting = await waitFor((message) => message.id === 15, "formatting response");
  if (formatting.error || !Array.isArray(formatting.result) || formatting.result.length === 0 || !JSON.stringify(formatting.result).includes("\\n")) {
    throw new Error(`Language server returned invalid formatting edits: ${JSON.stringify(formatting)}`);
  }

  const lookupDocumentUri = `${rootUri}/language-server-lookup-smoke.slop`;
  const lookupText = `app LookupSmoke
view LookupView {
  title "Lookup"
  data MissingData
  form LookupForm dispatch MissingAction {
    field accountId: lookup from data.items select id fields name where name required label "Account"
    submit "Save"
  }
}`;
  send({ jsonrpc: "2.0", method: "textDocument/didOpen", params: { textDocument: { uri: lookupDocumentUri, languageId: "slopmissle", version: 1, text: lookupText } } });
  const lookupDiagnostics = await waitFor((message) => message.method === "textDocument/publishDiagnostics" && message.params?.uri === lookupDocumentUri, "lookup document diagnostics");
  const lookupParserErrors = lookupDiagnostics.params.diagnostics.filter((diagnostic) => /expecting:|but found:/iu.test(diagnostic.message));
  if (lookupParserErrors.length > 0) {
    throw new Error(`Bundled language server rejected lookup form syntax: ${JSON.stringify(lookupParserErrors)}`);
  }

  send({ jsonrpc: "2.0", id: 16, method: "shutdown", params: null });
  await waitFor((message) => message.id === 16, "shutdown response");
  send({ jsonrpc: "2.0", method: "exit", params: null });
  console.log(`Slopmissle LSP smoke passed: diagnostics, lookup forms, completions and snippets, semantic tokens, hover, symbols, definitions, references, rename, formatting, quick fixes, cross-file signatures, inlay hints, and identity refactors.`);
} finally {
  server.kill();
}
