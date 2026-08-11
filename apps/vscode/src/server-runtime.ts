import { startManagedLanguageServer, type LanguageServerConnection } from "./server-lifecycle.js";

export interface LanguageServerRuntimePorts<Connection extends LanguageServerConnection, Shared> {
  createConnection(): Connection;
  createServices(connection: Connection): { shared: Shared };
  start(shared: Shared): void;
}

export function bootLanguageServer<Connection extends LanguageServerConnection, Shared>(
  ports: LanguageServerRuntimePorts<Connection, Shared>,
): { connection: Connection; shared: Shared } {
  return startManagedLanguageServer(ports);
}
