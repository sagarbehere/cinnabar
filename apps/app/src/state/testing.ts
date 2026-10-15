// The whole store for unit tests (ADR 112): over the SQLite stand-in, with a fixed clock and this
// device's state in memory. Only test files import it (a dependency rule).
import { fixedClock, openTestCore, type TestCore } from '@cinnabar/core/testing';
import type { StorageAdapter, StorageFault } from '@cinnabar/storage/adapter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import type { ThemePreference } from '@cinnabar/ui/logic';
import { createAppStore, type AppOptions, type AppStore } from '../store';

export interface TestStore {
  store: AppStore;
  /** A core over the store's storage, signing as the store does, for the test's own writes and reads (`readTask`, `core.task`). */
  core: TestCore;
  /** [UI-73] Storage faults the store reported: a test expects none unless it makes one. */
  faults: StorageFault[];
}

/** A theme host in memory ([UI-22]). */
function memoryTheme(start: ThemePreference = 'system'): AppOptions['theme'] {
  let preference = start;
  return { get preference() { return preference; }, set: async (next) => void (preference = next) };
}

/**
 * The store's storage answering each query a turn later, as Evolu's worker does: the SQLite stand-in
 * answers within the same turn, so work that isn't awaited would still finish before a job ends.
 */
const answeringLater = (storage: StorageAdapter): StorageAdapter =>
  new Proxy(storage, {
    get: (target, name, receiver) => (name === 'query'
      ? async (q: Parameters<StorageAdapter['query']>[0]) => {
        await new Promise((next) => setTimeout(next, 0));
        return target.query(q);
      }
      : Reflect.get(target, name, receiver)),
  });

/**
 * Opens the store as the app does, on a new account (its built-in views written, ADR 083); `options`
 * replace the defaults. `answersLater`: the store's queries are answered a turn later (`answeringLater`).
 */
export async function createTestStore(options: Partial<AppOptions> & { answersLater?: boolean } = {}): Promise<TestStore> {
  const { answersLater, ...replaced } = options;
  const core = await openTestCore({ clock: options.clock ?? fixedClock() });
  const faults: StorageFault[] = [];
  const store = await createAppStore({
    storage: answersLater ? answeringLater(core.storage) : core.storage, localState: createMemoryLocalState(), clock: core.ctx.clock, device: core.ctx.device, platform: 'mac',
    theme: memoryTheme(), newAccount: true, onFault: (fault) => void faults.push(fault), textFocused: () => false, watchDay: () => undefined,
    ...replaced,
  });
  return { store, core, faults };
}
