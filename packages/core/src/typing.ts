// [UI-90] ADR 175 decisions 2 and 3: text typed that isn't saved yet, kept on this device while the app is hidden, so
// it comes back if the app is ended meanwhile: a new task's title (the entry row's, the phone's sheet's) or an open row
// edit's. Kept in LocalState, never synced; what may be restored is decided here, where the agent or the phone would
// ask too.
import { isRecord } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { msBetween } from './clock';
import type { CoreContext } from './context';
import { localValue, updateLocal } from './local-value';
import type { EntryPlace } from './placement';
import { liveTaskOrNull } from './live-tasks';

/** [UI-90] Kept text older than this is dropped, not restored. */
export const KEPT_TYPING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What is kept: the window it was typed in (each window of the app keeps its own: ADR 167 shares LocalState between
 * them), where the text belongs (the view open; a new task's parent and its place there, or the task renamed), and
 * when (an instant, the clock's).
 */
export type KeptTyping =
  | {
      kind: 'entry';
      window: string;
      view: string;
      parent: string | null;
      place: EntryPlace;
      text: string;
      at: string;
      /** [CMD-27] The task Tab nests the row under (the one entered just before, or the one N opened it below; B-170). */
      previous?: string;
      /** [VIEW-18] ADR 212 decision 5 (B-166): the group it was opened in, whose value its task takes ('' for "No value"). */
      group?: string;
    }
  | { kind: 'rename'; window: string; view: string; task: string; text: string; at: string };

const isId = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isIdOrNull = (v: unknown): v is string | null => v === null || isId(v);
const readPlace = (v: unknown): EntryPlace | undefined =>
  v === 'first' || v === 'last' ? v : isRecord(v) && isId(v.after) ? { after: v.after } : undefined;

/** [UI-90] One window's kept text, read: what another version or a cut-off write left reads as nothing kept (lesson 6). */
export function readKeptTyping(v: unknown): KeptTyping | undefined {
  if (
    !isRecord(v) ||
    typeof v.text !== 'string' ||
    v.text === '' ||
    !isId(v.window) ||
    !isId(v.view) ||
    typeof v.at !== 'string' ||
    Number.isNaN(msBetween(v.at, v.at))
  )
    return undefined;
  const common = { window: v.window, view: v.view, text: v.text, at: v.at };
  const place = readPlace(v.place);
  if (v.kind === 'entry' && isIdOrNull(v.parent) && place)
    return {
      kind: 'entry',
      ...common,
      parent: v.parent,
      place,
      ...(isId(v.previous) ? { previous: v.previous } : {}),
      ...(typeof v.group === 'string' ? { group: v.group } : {}),
    }; // a `previous` or `group` that doesn't read: none, the text kept
  if (v.kind === 'rename' && isId(v.task)) return { kind: 'rename', ...common, task: v.task };
  return undefined;
}

/** [DATA-13] [UI-90] The text each window kept while hidden, in this account, on this device; entries that don't read are left out. */
export const TYPING = localValue<readonly KeptTyping[]>('typing', 'account', (v) =>
  Array.isArray(v) ? v.flatMap((e) => readKeptTyping(e) ?? []) : undefined,
);

/**
 * [UI-90] Keeps what `window` has typed now in place of what it kept, or forgets its own (`null`); other windows' stay.
 * Nothing typed and nothing of its own kept writes nothing: the page hides and shows on every unlock, and a write then
 * reaches a database that may be stuck after the hide, where ADR 233's reload counts it as a write waiting.
 */
export const keepTyping = (
  local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>,
  window: string,
  typed: KeptTyping | null,
): Promise<void> =>
  updateLocal(local, TYPING, (kept) => {
    if (!typed && !(kept ?? []).some((e) => e.window === window)) return { answer: undefined };
    const others = (kept ?? []).filter((e) => e.window !== window);
    const next = typed ? [...others, typed] : others;
    return { keep: next.length ? next : null, answer: undefined };
  });

/**
 * [UI-90] What of a window's kept text may come back: nothing when it is older than `KEPT_TYPING_DAYS`, or its view, its
 * task, or its new task's parent has gone (deleted, or in the Trash, on another device meanwhile).
 */
export function typingToRestore(
  kept: KeptTyping | undefined,
  o: { now: string; viewExists: (id: string) => boolean; taskExists: (id: string) => boolean },
): KeptTyping | null {
  if (!kept || msBetween(kept.at, o.now) > KEPT_TYPING_DAYS * DAY_MS || !o.viewExists(kept.view)) return null;
  const task = kept.kind === 'rename' ? kept.task : kept.parent;
  return task === null || o.taskExists(task) ? kept : null;
}

/**
 * [UI-90] At a start: the text kept by windows that have gone (`alive` says which are still open, holding theirs), taken
 * and forgotten; what comes back is the newest that may, its one task looked up live in this account. A window still
 * open keeps its own, so a second window doesn't take text the first still holds.
 */
export async function takeKeptTyping(
  ctx: CoreContext,
  local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>,
  o: { now: string; viewExists: (id: string) => boolean; alive: (window: string) => boolean },
): Promise<KeptTyping | null> {
  const gone = await updateLocal(local, TYPING, (list) => {
    const kept = list ?? [];
    const open = kept.filter((e) => o.alive(e.window));
    const answer = kept.filter((e) => !o.alive(e.window));
    return open.length < kept.length ? { keep: open.length ? open : null, answer } : { answer };
  });
  for (const e of [...gone].sort((a, b) => msBetween(a.at, b.at))) {
    // newest first
    const task = e.kind === 'rename' ? e.task : e.parent;
    const live = task === null || (await liveTaskOrNull(ctx, task)) !== null;
    const back = typingToRestore(e, { now: o.now, viewExists: o.viewExists, taskExists: () => live });
    if (back) return back;
  }
  return null;
}
