import type { ExtensionContext } from "vscode";
import {
  LanguageClient,
  TransportKind,
} from "vscode-languageclient/node";
import { LanguageClientLifecycle } from "./extension-lifecycle.js";
import { activateLanguageExtension } from "./extension-runtime.js";

const lifecycle = new LanguageClientLifecycle();

export async function activate(context: ExtensionContext): Promise<void> {
  await activateLanguageExtension(lifecycle, {
    transportIpc: TransportKind.ipc,
    createClient: (id, name, serverOptions, clientOptions) => new LanguageClient(id, name, serverOptions, clientOptions),
  }, context);
}

export async function deactivate(): Promise<void> {
  await lifecycle.deactivate();
}
