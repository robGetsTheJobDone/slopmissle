import { createConnection, ProposedFeatures } from "vscode-languageserver/node";
import { NodeFileSystem } from "langium/node";
import { startLanguageServer } from "langium/lsp";
import { createSlopmissleLspServices } from "../../../packages/dsl/src/slopmissle-module.js";
import { bootLanguageServer } from "./server-runtime.js";

bootLanguageServer({
  createConnection: () => createConnection(ProposedFeatures.all),
  createServices: (connection) => createSlopmissleLspServices({ connection, ...NodeFileSystem }),
  start: (shared) => startLanguageServer(shared),
});
