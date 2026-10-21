// Local-only UI state stores ([DATA-13]).
import type { LocalState } from './adapter';

export type { LocalState };

/** In-memory local state, for tests and stories; stores given the same one are two windows of a device. */
export function createMemoryLocalState(initial: Record<string, unknown> = {}): LocalState {
  const values = new Map(Object.entries(initial));
  const listeners = new Set<() => void>();
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value);
      listeners.forEach((listener) => listener());
    },
    // Every store opened on one memory state is a window of one device (ADR 167).
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
