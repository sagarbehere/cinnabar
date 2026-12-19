// [UI-124] ADR 250 decision 18: what opening a task's address does (`task-address.ts` reads it), as the tasks are now.
import type { CoreContext } from './context';
import type { Schema } from './query';
import { readTaskWhere } from './task-as-read';

/** [UI-124] What opening an address says when it opens no task. */
export const LINK_WORDS = {
  trash: 'That task is in the Trash',
  gone: 'That task isn’t on this device: deleted for good, or not synced here yet',
} as const;

/** [UI-124] What opening an address does: the task to select (any live one, done too), or what it says instead. */
export type LinkOutcome = { kind: 'task'; select: string } | { kind: 'trash' | 'gone'; say: string };

/**
 * [UI-124] Opening an address, as the tasks are now: a live task, open or done (a done copy too), selected, through the
 * one way of opening a task from outside the list (a link names a task to look at, unlike a reminder); one in the Trash
 * says so, the Trash not opened; an id this device doesn't hold says it isn't here. It never writes.
 */
export async function linkOutcome(ctx: CoreContext, schema: Schema, id: string): Promise<LinkOutcome> {
  const where = await readTaskWhere(ctx, schema, id);
  if (where.kind === 'task') return { kind: 'task', select: where.task.id };
  return { kind: where.kind, say: LINK_WORDS[where.kind] };
}

/** [UI-124] [UI-113] What opening an address did, for the diagnostic log: `LinkOutcome`'s kinds, or nothing opened (not a task's address; the app not ready). */
export type LinkKind = LinkOutcome['kind'] | 'unread' | 'not-ready';
