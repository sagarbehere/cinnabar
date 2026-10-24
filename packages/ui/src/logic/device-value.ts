// A value of this device applied on the page: the theme ([UI-02]), the text size ([UI-94]). Kept in the local-only state
// ([DATA-13]), held here reactively so what shows it reads it from its host (R-11), applied whenever it changes, and
// followed when another window keeps another (ADR 167). One owner, so each preference sets and follows the same way (R-263).
import { readLocal, writeLocal, type LocalValue } from '@cinnabar/core';
import { shallowRef } from 'vue';

/** What a device value needs of the local-only state (storage's `LocalState` has it; ui doesn't import storage, ADR 059). */
export interface LocalStore {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
}

/** A device's value as the app holds it. */
export interface DeviceValue<T> {
  /** Reactive: a computed or a template that reads it follows a change. */
  readonly value: T;
  /** Keeps `next` on this device, then shows it; `null` forgets it, so the fallback shows. */
  set: (next: T | null) => Promise<void>;
  /** ADR 167: the value as kept now, which another window may have changed; writes nothing. */
  follow: () => Promise<void>;
}

/** Applies the kept value, or `fallback` when none is kept or what is kept doesn't read, now and on every change. */
export async function startDeviceValue<T>(local: LocalStore, kept: LocalValue<T>, fallback: T, apply: (value: T) => void): Promise<DeviceValue<T>> {
  const read = async (): Promise<T> => (await readLocal(local, kept)) ?? fallback;
  const current = shallowRef<T>(await read());
  const show = (value: T) => {
    current.value = value;
    apply(value);
  };
  show(current.value);
  return {
    get value() {
      return current.value;
    },
    // Kept first, then shown: a write that fails leaves the window showing what is kept.
    async set(next) {
      await writeLocal(local, kept, next);
      show(next ?? fallback);
    },
    follow: async () => show(await read()),
  };
}
