// A value of this device applied on the page: the theme ([UI-02]), the text size ([UI-94]). Kept in the local-only state
// ([DATA-13]), held here reactively so what shows it reads it from its host (R-11), applied whenever it changes, and
// followed when another window keeps another (ADR 167). One owner, so each preference sets and follows the same way (R-263).
import { readLocal, writeLocal, type LocalValue } from '@cinnabar/core';
import { shallowRef } from 'vue';

/** What a device value needs of the local-only state (storage's `LocalState` has it; ui doesn't import storage, ADR 059). */
export interface LocalStore {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
  /** ADR 167, R-304: a write waits for any other window's read-change-write (`writeLocal`). */
  oneAtATime: <T>(job: () => Promise<T>) => Promise<T>;
}

/** A device's value as the app holds it. */
export interface DeviceValue<T> {
  /** Reactive: a computed or a template that reads it follows a change. */
  readonly value: T;
  /** Reactive: whether a value is kept, so a control that forgets it knows there is one, whatever its value (R-270). */
  readonly chosen: boolean;
  /** Keeps `next` on this device, then shows it as every reader of it reads it; `null` forgets it, so the fallback shows. */
  set: (next: T | null) => Promise<void>;
  /** ADR 167: the value as kept now, which another window may have changed; writes nothing. */
  follow: () => Promise<void>;
}

/** Applies the kept value, or `fallback` when none is kept or what is kept doesn't read, now and on every change. */
export async function startDeviceValue<T>(
  local: LocalStore,
  kept: LocalValue<T>,
  fallback: T,
  apply: (value: T) => void,
): Promise<DeviceValue<T>> {
  const current = shallowRef<T>(fallback);
  const chosen = shallowRef(false);
  /** What is kept as its reader reads it (R-269: as another window and the next start see it), or none. */
  const show = (value: T | undefined) => {
    chosen.value = value !== undefined;
    current.value = value ?? fallback;
    apply(current.value);
  };
  show(await readLocal(local, kept));
  return {
    get value() {
      return current.value;
    },
    get chosen() {
      return chosen.value;
    },
    // Kept first, then shown: a write that fails leaves the window showing what is kept.
    async set(next) {
      await writeLocal(local, kept, next);
      show(next === null ? undefined : kept.read(next));
    },
    follow: async () => show(await readLocal(local, kept)),
  };
}
