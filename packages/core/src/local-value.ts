// [DATA-13] A value kept on this device only (R-142, ADR 160): its key, whose it is, and its reader. Each is defined
// beside its concept's owner, exported (the catalogue's test finds the exported ones) and listed in `LOCAL_STATE`
// (`local-state.ts`); it is read only through `readLocal`, and read, changed and written back only through `updateLocal`.
import type { LocalState } from '@cinnabar/storage/adapter';

/** Whose a local value is: this device's own, which a join carries into the joined account (ADR 140), or the account's. */
type LocalScope = 'device' | 'account';

export interface LocalValue<T> {
  readonly key: string;
  readonly scope: LocalScope;
  /** What is stored, as this version can use it, else undefined (lesson 6): never throws. */
  readonly read: (stored: unknown) => T | undefined;
}

export const localValue = <T>(
  key: string,
  scope: LocalScope,
  read: (stored: unknown) => T | undefined,
): LocalValue<T> => ({ key, scope, read });

/** A switch kept on this device only, a device's own (which a join carries): what isn't a yes or no reads as unset. */
export const deviceSwitch = (key: string): LocalValue<boolean> =>
  localValue<boolean>(key, 'device', (v) => (typeof v === 'boolean' ? v : undefined));

/** A device switch as read: on unless turned off on this device. */
export const switchOn = (kept: boolean | undefined): boolean => kept ?? true;

/** The value kept on this device, or undefined when none is, or what is kept doesn't read. */
export async function readLocal<T>(local: Pick<LocalState, 'get'>, value: LocalValue<T>): Promise<T | undefined> {
  const stored = await local.get(value.key);
  return stored === undefined ? undefined : value.read(stored);
}

/**
 * Keeps `next` on this device; `null` forgets it. ADR 167, R-304: under the windows' lock (`LocalState.oneAtATime`), so
 * it never lands between another window's read and write of the value (`updateLocal`).
 */
export const writeLocal = <T>(
  local: Pick<LocalState, 'set' | 'oneAtATime'>,
  value: LocalValue<T>,
  next: T | null,
): Promise<void> => local.oneAtATime(() => local.set(value.key, next));

/** What a change of a kept value decides: what to keep (`null` forgets it; left out, nothing is written), and what to answer. */
export type LocalChange<T, R> = { keep?: T | null; answer: R };

/**
 * ADR 167, R-304: reads `value`, decides with `change` what follows from it (it may read more, as `setSyncPaused` reads
 * the keys kept before), and keeps that, while no other window reads or writes kept values (`LocalState.oneAtATime`),
 * so what another window kept meanwhile is never written over.
 */
export const updateLocal = <T, R>(
  local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>,
  value: LocalValue<T>,
  change: (kept: T | undefined) => LocalChange<T, R> | Promise<LocalChange<T, R>>,
): Promise<R> =>
  local.oneAtATime(async () => {
    const { keep, answer } = await change(await readLocal(local, value));
    if (keep !== undefined) await local.set(value.key, keep); // the lock is held: not `writeLocal`, which would wait for it
    return answer;
  });
