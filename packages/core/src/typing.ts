// [UI-90] ADR 175 decisions 2 and 3: text typed that isn't saved yet, kept on this device while the app is hidden, so
// it comes back if the app is ended meanwhile: a new task's title (the entry row's, the phone's sheet's) or an open row
// edit's. Kept in LocalState, never synced; what may be restored is decided here, where the agent or the phone would
// ask too.
import type { LocalState } from '@cinnabar/storage/adapter';
import { msBetween } from './clock';
import type { CoreContext } from './context';
import { localValue, readLocal, writeLocal } from './local-value';
import { liveTaskOrNull } from './tasks';

/** [UI-90] Kept text older than this is dropped, not restored. */
export const KEPT_TYPING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What is kept: where the text belongs (the view open, and the parent of a new task or the task renamed), and when (an instant, the clock's). */
export type KeptTyping =
  | { kind: 'entry'; view: string; parent: string | null; text: string; at: string }
  | { kind: 'rename'; view: string; task: string; text: string; at: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isId = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** [UI-90] The reader: what another version or a cut-off write left reads as nothing kept, never an error (lesson 6). */
export function readKeptTyping(v: unknown): KeptTyping | undefined {
  if (!isObject(v) || typeof v.text !== 'string' || v.text === '' || !isId(v.view) || typeof v.at !== 'string' || Number.isNaN(msBetween(v.at, v.at))) return undefined;
  if (v.kind === 'entry' && (v.parent === null || isId(v.parent))) return { kind: 'entry', view: v.view, parent: v.parent, text: v.text, at: v.at };
  if (v.kind === 'rename' && isId(v.task)) return { kind: 'rename', view: v.view, task: v.task, text: v.text, at: v.at };
  return undefined;
}

/** [DATA-13] [UI-90] The text kept while the app is hidden, in this account, on this device. */
export const TYPING = localValue<KeptTyping>('typing', 'account', readKeptTyping);

/** [UI-90] Keeps what is typed now, or forgets what was kept (`null`): nothing typed, or the app still holds it. */
export const keepTyping = (local: Pick<LocalState, 'set'>, typed: KeptTyping | null): Promise<void> => writeLocal(local, TYPING, typed);

/**
 * [UI-90] What of the kept text comes back at the next start: nothing when it is older than `KEPT_TYPING_DAYS`, or
 * its view, its task, or its new task's parent has gone (deleted, or in the Trash, on another device meanwhile).
 */
export function typingToRestore(kept: KeptTyping | undefined, o: { now: string; viewExists: (id: string) => boolean; taskExists: (id: string) => boolean }): KeptTyping | null {
  if (!kept || msBetween(kept.at, o.now) > KEPT_TYPING_DAYS * DAY_MS || !o.viewExists(kept.view)) return null;
  const task = kept.kind === 'rename' ? kept.task : kept.parent;
  return task === null || o.taskExists(task) ? kept : null;
}

/**
 * [UI-90] Reads the kept text and forgets it (it is restored once, or dropped): what comes back, if anything, its one
 * task looked up live in this account.
 */
export async function takeKeptTyping(ctx: CoreContext, local: Pick<LocalState, 'get' | 'set'>, o: { now: string; viewExists: (id: string) => boolean }): Promise<KeptTyping | null> {
  const kept = await readLocal(local, TYPING);
  if (kept === undefined) return null;
  await keepTyping(local, null);
  const task = kept.kind === 'rename' ? kept.task : kept.parent;
  const live = task === null || (await liveTaskOrNull(ctx, task)) !== null;
  return typingToRestore(kept, { now: o.now, viewExists: o.viewExists, taskExists: () => live });
}
