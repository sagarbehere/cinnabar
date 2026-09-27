// Local-only UI state (expanded rows, pane width, last view, theme override). Never synced ([DATA-13]).
export interface LocalState {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

/** In-memory local state, for tests and stories. */
export function createMemoryLocalState(initial: Record<string, unknown> = {}): LocalState {
  const values = new Map(Object.entries(initial));
  return {
    get: async <T>(key: string) => values.get(key) as T | undefined,
    set: async (key, value) => {
      values.set(key, value);
    },
  };
}
