// [UI-124] The OS's half of a task's address (ADR 250 decision 18): the addresses the app is opened with. A shell that
// offers it has one (`tauri-linker.ts`, gated by `host.ts`); in a browser it is null, the page's own address read instead
// (`state/addresses.ts`, through `history.ts`).

export interface Linker {
  /**
   * Calls `opened` with each address the app is opened with: the one that launched it, once a launch, then each one
   * opened while it runs. Called once, by the start, once it listens.
   */
  onOpen: (opened: (url: string) => void) => Promise<void>;
}
