// ADR 250 decision 9 (Amendment 2 point 5): `undo`, the agent's ⌘Z. It takes back a token's own last steps, newest first,
// each in a commit of its own through the app's revert ([CMD-15], [CMD-46]): only rows still as the step left them, so
// what the person or another device changed since stays. A step leaves the list once undone, or once it can't be taken
// back at all, which ends the call. A step a newer version stored stays, and ends it too. Undo writes back only what the
// agent itself wrote, so it runs while the account holds newer data (decision 11); it isn't counted toward the ceiling.
import { APP_DISPLAY_NAME } from '../app-info';
import { undoneText } from '../commands/toasts';
import type { CoreContext } from '../context';
import { resultOf } from '../commands/undo';
import { revert } from '../undo-rows';
import { doneRow } from './ceiling';
import { touchedIds } from './steps';
import { dropStep, listSteps, type StoredStep } from './undo-list';
import { UNDO_PREVIEW_TEXT } from './words';
import type { LocalMutation } from '@cinnabar/storage/adapter';

/** [AGENT-28] The answer when the token has no step to take back. */
export const NOTHING_TO_UNDO = 'Nothing to undo.';

/** [AGENT-28] Why `n`, how many steps an undo takes back, can't be: a whole number of 1 or more; else null. */
export const undoCountProblem = (n: number): string | null =>
  Number.isSafeInteger(n) && n >= 1 ? null : 'n must be a whole number of 1 or more.';
/** [AGENT-28] A dry run's steps: each by its label, or the kind that ends the list there. */
type PreviewStep = { label: string | null; kind: StoredStep['kind'] };

/** [AGENT-28] A dry run's own line: what follows, or "Nothing to undo." when it would reach no step. */
export const undoPreviewHeading = (steps: readonly PreviewStep[]): string =>
  steps.length ? UNDO_PREVIEW_TEXT : NOTHING_TO_UNDO;

/**
 * [AGENT-28] A dry run in words, for the person on the agent's machine (`cinnabar-agent undo --dry-run`): its heading,
 * then each step it would reach by its label, a newer or unreadable one by why the call stops there.
 */
export const undoPreviewLines = (steps: readonly PreviewStep[]): string[] => [
  undoPreviewHeading(steps),
  ...steps.map((s) =>
    s.kind === 'newer' ? NEWER_STEP : s.kind === 'unreadable' ? UNREADABLE_STEP : `- ${s.label ?? ''}`,
  ),
];

/** [AGENT-28] A step a newer version stored: kept, and the call ends there (Amendment 2 point 5). */
export const NEWER_STEP = `The next step was written by a newer version of ${APP_DISPLAY_NAME}, so this version can’t undo it.`;
/** [AGENT-28] A step whose contents can't be read: it can never be taken back, so it leaves the list and the call ends. */
export const UNREADABLE_STEP = 'The next step can’t be read, so it was removed from the list without being undone.';

/** [AGENT-28] What an `undo` call did: a line per step it reached, and whether it wrote (its `request_id` is then kept). */
export interface UndoneSteps {
  lines: string[];
  /** [AGENT-07] The tasks and views its reverts wrote, by id. */
  changed: { tasks: string[]; views: string[] };
  /** The done row that keeps the call's `request_id`, written with its first commit; null when it wrote nothing. */
  doneId: string | null;
}

/**
 * [AGENT-28] Takes back `token`'s last `n` steps, newest first, each its own commit, stopping at the first it can't take
 * back at all (a newer step, one that can't be read, or one whose every row changed since). The first commit also keeps
 * the call's `requestId` (`doneRow`, no tasks counted), so a retry after any of them writes nothing more.
 */
export async function undoSteps(
  ctx: CoreContext,
  token: string,
  o: { n: number; requestId?: string | undefined },
): Promise<UndoneSteps> {
  const steps = await listSteps(ctx, token, o.n);
  if (!steps.length) return { lines: [NOTHING_TO_UNDO], changed: { tasks: [], views: [] }, doneId: null };
  const lines: string[] = [];
  const wrote = { tasks: new Set<string>(), views: new Set<string>() };
  let doneId: string | null = null;
  /** The call's own row, joining its first commit: none without a `request_id`. */
  const firstCommit = (): LocalMutation[] => {
    if (doneId !== null || o.requestId === undefined) return [];
    const row = doneRow(ctx, token, { tasks: 0, bytes: 0 }, { requestId: o.requestId, text: null });
    doneId = row.id;
    return [row];
  };
  for (const step of steps) {
    if (step.kind === 'newer') {
      lines.push(NEWER_STEP);
      break;
    }
    if (step.kind === 'unreadable') {
      await ctx.storage.mutate([dropStep(step.id), ...firstCommit()]); // no revert: nothing of it can be read
      lines.push(UNREADABLE_STEP);
      break;
    }
    const out = await revert(ctx, step.set, { commitWith: () => [dropStep(step.id), ...firstCommit()] });
    const touched = touchedIds(out.applied);
    for (const id of touched.tasks) wrote.tasks.add(id);
    for (const id of touched.views) wrote.views.add(id);
    const result = resultOf(step.label, out);
    lines.push(undoneText(result));
    if (!result.applied) break; // it couldn't be taken back at all: it left the list, and the call ends there ([CMD-46])
  }
  return { lines, changed: { tasks: [...wrote.tasks], views: [...wrote.views] }, doneId };
}
