export interface ManagedLanguageClient {
  start(): Promise<unknown>;
  stop(): Promise<unknown>;
}

export class LanguageClientLifecycle {
  private client: ManagedLanguageClient | undefined;
  private transition: Promise<void> = Promise.resolve();

  private serialize(operation: () => Promise<void>): Promise<void> {
    const result = this.transition.then(operation, operation);
    this.transition = result.then(() => undefined, () => undefined);
    return result;
  }

  async activate(create: () => ManagedLanguageClient, register: (client: ManagedLanguageClient) => void): Promise<void> {
    return this.serialize(async () => {
      const previous = this.client;
      this.client = undefined;
      if (previous) await previous.stop();
      const next = create();
      try {
        await next.start();
        register(next);
        this.client = next;
      } catch (error) {
        try { await next.stop(); } catch { /* Preserve the activation failure. */ }
        throw error;
      }
    });
  }

  async deactivate(): Promise<void> {
    return this.serialize(async () => {
      const active = this.client;
      this.client = undefined;
      if (active) await active.stop();
    });
  }
}
