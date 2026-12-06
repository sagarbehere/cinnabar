// ADR 250 decision 10: retries are safe. A write call's answer is kept, with its `request_id`, in the call's
// `_agent_done` row (`doneRow`, `ceiling.ts`) for a day; the same id from the same token within it finds that answer, so
// the runner (4i) answers again without writing. This module owns the answer as stored: its form, its reading, its limits.
import { isRecord, ordinal } from '@cinnabar/filter';
import type { LocalMutation, SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from '../context';
import { parsedJson } from '../json';
import { BYTES_KEPT, bytesOf, keptAge, STEPS_KEPT } from './kept';

/** The stored answer's shape: raised whenever it changes (its `value` is the tool's answer, unit 6's to shape). */
export const ANSWER_FORM = 1;

/** [AGENT-26] What a retry answers when its call's answer can't be read: cleared by the limits, damaged, or newer. */
export const ALREADY_DONE = 'Already done; its answer can’t be read.';

/** [AGENT-26] A write call's answer as stored (`doneRow`'s `answer`), with the tool that gave it. */
export const answerText = (tool: string, value: unknown): string => JSON.stringify({ form: ANSWER_FORM, tool, value });

/** [AGENT-26] [AGENT-27] A committed call's answer written into its done row (`doneRow`'s id), after the commit. */
export const answerRow = (doneId: string, tool: string, value: unknown): LocalMutation => ({
  type: 'upsert',
  table: '_agent_done',
  id: doneId,
  values: { answer: answerText(tool, value) },
});

/** [AGENT-26] A retry's answer: the call's own, or one that can't be read ([`ALREADY_DONE`]), the call having been made. */
export type StoredAnswer = { kind: 'answer'; tool: string; value: unknown } | { kind: 'unreadable' };

/** An answer's stored text as read: of a form this version knows, else unreadable (never a throw). */
function readAnswer(stored: SqlValue): StoredAnswer {
  const read = typeof stored === 'string' ? parsedJson(stored) : null;
  const body = read?.value;
  if (!isRecord(body) || !('value' in body) || typeof body.tool !== 'string') return { kind: 'unreadable' };
  const form = body.form;
  return Number.isSafeInteger(form) && (form as number) >= 1 && (form as number) <= ANSWER_FORM
    ? { kind: 'answer', tool: body.tool, value: body.value }
    : { kind: 'unreadable' };
}

/**
 * [AGENT-26] The answer token `token` (its random id) was given for a write call with `requestId` within the day before
 * `ctx.clock.now()` (`keptAge`), else null: the call wasn't made, or not within a day. Two rows of one id (only damage
 * or a race makes them) answer by the newest.
 */
export async function storedAnswer(ctx: CoreContext, token: string, requestId: string): Promise<StoredAnswer | null> {
  const now = ctx.clock.now();
  const rows = await ctx.storage.query<{ id: string; at: SqlValue; answer: SqlValue }>({
    sql: 'SELECT id, at, answer FROM _agent_done WHERE token = ? AND request_id = ?',
    params: [token, requestId],
  });
  const kept = rows.filter((r) => keptAge(r.at, now) !== null);
  kept.sort((a, b) => (keptAge(a.at, now) as number) - (keptAge(b.at, now) as number) || ordinal(b.id, a.id));
  return kept.length ? readAnswer(kept[0]!.answer) : null;
}

/**
 * [AGENT-26] The token's answers past its limits once `adding` (the answer being stored) joins them: beyond the newest
 * 2,500, or the oldest past 100 MB, `adding` always kept. Each is cleared, not deleted: its row keeps its `request_id`,
 * so a retry still finds the call made ([`ALREADY_DONE`]), and its count, which an hour's ceiling may still need. Ordered
 * by time then id; a clock set back reorders them, harmlessly, as `adding` stays. Rows past keeping are `staleDoneRows`'.
 */
export async function answersPastLimits(ctx: CoreContext, token: string, adding: string): Promise<LocalMutation[]> {
  const now = ctx.clock.now();
  const rows = await ctx.storage.query<{ id: string; at: SqlValue; bytes: number }>({
    sql: 'SELECT id, at, length(CAST(answer AS BLOB)) AS bytes FROM _agent_done WHERE token = ? AND answer IS NOT NULL',
    params: [token],
  });
  const kept = rows.flatMap((r) => {
    const age = keptAge(r.at, now);
    return age === null ? [] : [{ ...r, age }];
  });
  kept.sort((a, b) => a.age - b.age || ordinal(b.id, a.id)); // newest first
  let count = 1;
  let bytes = bytesOf(adding);
  const past = kept.findIndex((r) => ++count > STEPS_KEPT || (bytes += r.bytes) > BYTES_KEPT);
  return past < 0
    ? []
    : kept.slice(past).map((r) => ({ type: 'upsert', table: '_agent_done', id: r.id, values: { answer: null } }));
}
