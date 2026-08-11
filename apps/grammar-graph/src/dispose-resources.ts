export function disposeResources(resources: ReadonlyArray<(() => void) | undefined>, cleanup: () => void): void {
  let failure: unknown;
  for (const dispose of resources) {
    if (!dispose) continue;
    try { dispose(); } catch (error) { if (failure === undefined) failure = error; }
  }
  try { cleanup(); } catch (error) { if (failure === undefined) failure = error; }
  if (failure !== undefined) throw failure;
}
