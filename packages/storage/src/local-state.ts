// Local-only UI state stores ([DATA-13]).
import type { LocalState } from './adapter';

export type { LocalState };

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
