import type { LanguageClientLifecycle, ManagedLanguageClient } from "./extension-lifecycle.js";

export interface ExtensionRuntimeContext {
  asAbsolutePath(relativePath: string): string;
  subscriptions: { push(value: unknown): unknown };
}

export interface ExtensionRuntimePorts<Client extends ManagedLanguageClient, Transport> {
  transportIpc: Transport;
  createClient(
    id: string,
    name: string,
    serverOptions: {
      run: { module: string; transport: Transport };
      debug: { module: string; transport: Transport; options: { execArgv: string[] } };
    },
    clientOptions: {
      documentSelector: Array<{ scheme: string; language: string }>;
      synchronize: { fileEvents: never[] };
    },
  ): Client;
}

export async function activateLanguageExtension<Client extends ManagedLanguageClient, Transport>(
  lifecycle: LanguageClientLifecycle,
  ports: ExtensionRuntimePorts<Client, Transport>,
  context: ExtensionRuntimeContext,
): Promise<void> {
  const serverModule = context.asAbsolutePath("dist/server.cjs");
  const serverOptions = {
    run: { module: serverModule, transport: ports.transportIpc },
    debug: {
      module: serverModule,
      transport: ports.transportIpc,
      options: { execArgv: ["--nolazy", "--inspect=6009"] },
    },
  };
  const clientOptions = {
    documentSelector: [{ scheme: "file", language: "slopmissle" }],
    synchronize: { fileEvents: [] },
  };
  await lifecycle.activate(
    () => ports.createClient("slopmissleAppLanguageServer", "Slopmissle Language Server", serverOptions, clientOptions),
    (client) => { context.subscriptions.push(client); },
  );
}
