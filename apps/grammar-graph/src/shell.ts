/**
 * Shell coordination: the centre tab bar, the chat column's collapse, file
 * open/download/drop, and the debounced compile loop.
 *
 * `main.ts` is wiring only. Everything that has to decide something — which
 * surface is up, what a drop means, when to recompile — lives here so it can be
 * tested without booting Monaco.
 */
import type { CompilerClient } from "./compiler-client.js";
import { errorMessage } from "./proposals.js";
import type { StudioStore } from "./store.js";

/**
 * The centre's three tabs. Flows first and default: the flow tier is what the
 * studio is for. The source is a tab here and a column nowhere.
 */
export const centreSurfaces = ["flow", "source", "preview"] as const;
export type CentreSurface = (typeof centreSurfaces)[number];

export const defaultCentreSurface: CentreSurface = "flow";

export interface CentreTabs {
  activate(surface: CentreSurface): void;
  active(): CentreSurface;
  dispose(): void;
}

export interface CentreTabsOptions {
  root?: Document | HTMLElement | undefined;
  onActivate?: ((surface: CentreSurface) => void) | undefined;
}

export function mountCentreTabs(options: CentreTabsOptions = {}): CentreTabs {
  const root = options.root ?? document;
  const doc = root instanceof Document ? root : root.ownerDocument;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>(".surface-tabs button[data-surface]")];
  let current: CentreSurface = defaultCentreSurface;

  function activate(surface: CentreSurface): void {
    current = surface;
    for (const button of buttons) button.classList.toggle("active", button.dataset["surface"] === surface);
    for (const name of centreSurfaces) doc.getElementById(`${name}-surface`)?.classList.toggle("active", name === surface);
    options.onActivate?.(surface);
    /*
     * Monaco is configured `automaticLayout: true` and the inactive surfaces
     * keep their box (style.css hides by visibility, not display), so it never
     * measures zero. This is belt and braces for anything that only relayouts
     * on a window resize.
     */
    doc.defaultView?.dispatchEvent(new Event("resize"));
  }

  const listeners = buttons.map((button) => {
    const listener = (): void => activate((button.dataset["surface"] ?? defaultCentreSurface) as CentreSurface);
    button.addEventListener("click", listener);
    return { button, listener };
  });

  activate(defaultCentreSurface);

  return {
    activate,
    active: () => current,
    dispose() {
      for (const entry of listeners) entry.button.removeEventListener("click", entry.listener);
    },
  };
}

/**
 * The chat column collapses to its toggle. It stays a grid column either way:
 * removing it would leave `.studio` with two children in three columns, which
 * is how the previous shell grew its void.
 */
export function mountChatToggle(elements: { studio: HTMLElement; toggle: HTMLButtonElement }): { dispose(): void } {
  const apply = (open: boolean): void => {
    elements.studio.dataset["chat"] = open ? "open" : "collapsed";
    elements.toggle.setAttribute("aria-expanded", String(open));
    elements.toggle.textContent = open ? "›" : "‹";
    elements.toggle.title = open ? "Collapse chat" : "Expand chat";
  };
  const listener = (): void => apply(elements.studio.dataset["chat"] !== "open");
  elements.toggle.addEventListener("click", listener);
  apply(elements.studio.dataset["chat"] !== "collapsed");
  return { dispose: () => elements.toggle.removeEventListener("click", listener) };
}

export interface FileTransferElements {
  file: HTMLInputElement;
  download: HTMLButtonElement;
  dropTarget: HTMLElement;
  dropMessage: HTMLElement;
}

/** Open a `.slop` file, drop one onto the shell, or download the current source. */
export function mountFileTransfer(store: StudioStore, elements: FileTransferElements): { dispose(): void } {
  const doc = elements.dropTarget.ownerDocument;

  async function load(file: File): Promise<void> {
    store.dispatch({ type: "load", fileName: file.name, source: await file.text() });
  }

  const onFile = (): void => { const file = elements.file.files?.[0]; if (file) void load(file); };
  const onDownload = (): void => {
    const state = store.getState();
    const link = doc.createElement("a");
    link.href = URL.createObjectURL(new Blob([state.source], { type: "text/plain" }));
    link.download = state.fileName.split("/").pop() ?? "app.slop";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const show = (event: Event): void => { event.preventDefault(); elements.dropMessage.hidden = false; };
  const hide = (event: Event): void => { event.preventDefault(); elements.dropMessage.hidden = true; };
  const onDrop = (event: Event): void => {
    const file = (event as DragEvent).dataTransfer?.files[0];
    if (file) void load(file);
  };

  elements.file.addEventListener("change", onFile);
  elements.download.addEventListener("click", onDownload);
  for (const name of ["dragenter", "dragover"]) elements.dropTarget.addEventListener(name, show);
  for (const name of ["dragleave", "drop"]) elements.dropTarget.addEventListener(name, hide);
  elements.dropTarget.addEventListener("drop", onDrop);

  return {
    dispose() {
      elements.file.removeEventListener("change", onFile);
      elements.download.removeEventListener("click", onDownload);
      for (const name of ["dragenter", "dragover"]) elements.dropTarget.removeEventListener(name, show);
      for (const name of ["dragleave", "drop"]) elements.dropTarget.removeEventListener(name, hide);
      elements.dropTarget.removeEventListener("drop", onDrop);
    },
  };
}

/** Debounce before the worker compile. Typing must not queue a compile per keystroke. */
export const compileDebounceMs = 180;

export interface CompileLoop {
  schedule(): void;
  dispose(): void;
}

export function createCompileLoop(store: StudioStore, client: CompilerClient, delay = compileDebounceMs): CompileLoop {
  let timer: number | undefined;
  return {
    schedule() {
      if (timer !== undefined) clearTimeout(timer);
      store.dispatch({ type: "compiling" });
      timer = setTimeout(() => {
        const { source, sourceVersion } = store.getState();
        client.compile(source, sourceVersion, "editor")
          .then((response) => store.dispatch({ type: "compiled", response }))
          .catch((error: unknown) => store.dispatch({ type: "aiStatus", status: { tone: "error", text: errorMessage(error) } }));
      }, delay) as unknown as number;
    },
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
