export interface LanguageServerConnection { dispose(): void }

export function startManagedLanguageServer<Connection extends LanguageServerConnection, Shared>(ports: {
  createConnection(): Connection;
  createServices(connection: Connection): { shared: Shared };
  start(shared: Shared): void;
}): { connection: Connection; shared: Shared } {
  const connection = ports.createConnection();
  try {
    const { shared } = ports.createServices(connection);
    ports.start(shared);
    return { connection, shared };
  } catch (error) {
    try { connection.dispose(); } catch { /* Preserve initialization failure. */ }
    throw error;
  }
}
