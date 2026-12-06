// ADR 250 decisions 9 and 15 (Amendment 2 points 1 and 5): a token's undo list, its steps of the last day kept in the
// local table `_agent_step` on the agent's device: each step's change set as the app's undo keeps it, its label and the
// version that wrote it. The runner (4i) adds a step's row to the step's commit and `undo` reads the list back; this
// module owns the row's form, its reading and the list's limits. A token is its random id, never its name.
import type { LocalMutation, Row, SqlValue, TableName } from '@cinnabar/storage/adapter';
import { isRecord, ordinal } from '@cinnabar/filter';
import { APP_VERSION } from '../app-info';
import { inChunks } from '../chunks';
import type { DeepReadonly } from '../commit-hook';
import type { CoreContext } from '../context';
import { parsedJson } from '../json';
import { SYNCED_TABLES } from '../tables';
import type { ChangeSet, Completion, RowChange } from '../tx';
import { BYTES_KEPT, bytesOf, keptAge, STEPS_KEPT } from './kept';

/**
 * The stored step's shape, and the synced schema its rows were written under: raised whenever either changes
 * (`undo-list.test.ts` records each form's schema), so a step from a build with tables or columns this one lacks reads as
 * `newer` and `revert` never meets a column it can't compare.
 */
export const STEP_FORM = 1;

/** [AGENT-25] A step of the list as read: where it stands (`seq`, newest highest) and what it is. */
export type StoredStep = { id: string; seq: number; at: string } & (
  { kind: 'step'; version: string; label: string; set: ChangeSet } | { kind: 'newer' } | { kind: 'unreadable' }
);

/** A step's place as read: a safe whole number with room for the next above it, else none (never in the way). */
const placeOf = (v: SqlValue): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v < Number.MAX_SAFE_INTEGER ? v : null;

/** [AGENT-25] The text a step is stored as: its form, the version that wrote it (words only), its label and change set. */
export const stepBody = (label: string, set: DeepReadonly<ChangeSet>): string =>
  JSON.stringify({ form: STEP_FORM, version: APP_VERSION, label, set });

/** The rows of `token`'s steps that can be placed, with their place: newest first, by `seq`, then id. */
async function placedSteps(ctx: CoreContext, token: string): Promise<{ id: string; seq: number; at: string }[]> {
  const now = ctx.clock.now();
  const rows = await ctx.storage.query<{ id: string; seq: SqlValue; at: SqlValue }>({
    sql: 'SELECT id, seq, at FROM _agent_step WHERE token = ?',
    params: [token],
  });
  return rows
    .flatMap((r) => {
      const seq = placeOf(r.seq);
      return seq === null || keptAge(r.at, now) === null ? [] : [{ id: r.id, seq, at: r.at as string }];
    })
    .sort((a, b) => b.seq - a.seq || ordinal(b.id, a.id));
}

/**
 * [AGENT-25] A step's row, to commit with the step: its body (`stepBody`), the time, and the token's next `seq` (its
 * highest + 1, safe as the runner writes one step at a time).
 */
export async function stepRow(
  ctx: CoreContext,
  token: string,
  body: string,
): Promise<Extract<LocalMutation, { type: 'upsert' }>> {
  const [newest] = await placedSteps(ctx, token);
  return {
    type: 'upsert',
    table: '_agent_step',
    id: ctx.ids(),
    values: { token, at: ctx.clock.now(), seq: (newest?.seq ?? 0) + 1, body },
  };
}

const isValue = (v: unknown): v is SqlValue =>
  v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const isRow = (v: unknown): v is Row => isRecord(v) && Object.values(v).every(isValue);
const isRowChange = (v: unknown): v is RowChange =>
  isRecord(v) &&
  SYNCED_TABLES.includes(v.table as TableName) &&
  typeof v.id === 'string' &&
  typeof v.created === 'boolean' &&
  isRow(v.after) &&
  isRow(v.original);
/** A forward write as `revert`'s outcome filters it (`only`, by table and id). */
const isForward = (v: unknown): v is ChangeSet['forward'][number] =>
  isRecord(v) && typeof v.table === 'string' && typeof v.id === 'string';
const isCompletion = (v: unknown): v is Completion =>
  isRecord(v) && typeof v.id === 'string' && typeof v.outcome === 'string';

/** A stored change set as read, `forward` none when absent (only an undo's outcome reads it); else null. */
function readSet(v: unknown): ChangeSet | null {
  if (!isRecord(v) || !Array.isArray(v.rows) || !Array.isArray(v.completions)) return null;
  const forward = v.forward ?? [];
  return v.rows.every(isRowChange) &&
    v.completions.every(isCompletion) &&
    Array.isArray(forward) &&
    forward.every(isForward)
    ? { forward, rows: v.rows, completions: v.completions }
    : null;
}

/** A step's body as read: a step of a form this version knows, one of a newer form, or one it can't read (never a throw). */
function readBody(stored: SqlValue): DistributiveOmit<StoredStep, 'id' | 'seq' | 'at'> {
  const body = typeof stored === 'string' ? parsedJson(stored)?.value : null;
  if (!isRecord(body) || !Number.isSafeInteger(body.form) || (body.form as number) < 1) return { kind: 'unreadable' };
  if ((body.form as number) > STEP_FORM) return { kind: 'newer' };
  const set = readSet(body.set);
  return set && typeof body.version === 'string' && typeof body.label === 'string'
    ? { kind: 'step', version: body.version, label: body.label, set }
    : { kind: 'unreadable' };
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * [AGENT-25] `token`'s steps of the last day (`keptAge`), newest first; the bodies of the first `limit` only (an undo of
 * one reads one). A row whose place or time can't be read is left out (pruned with the next step); one whose body can't
 * be read, or a newer version wrote, is listed in its place, marked so.
 */
export async function listSteps(ctx: CoreContext, token: string, limit = Infinity): Promise<StoredStep[]> {
  const placed = (await placedSteps(ctx, token)).slice(0, limit);
  const bodies = new Map(
    (
      await inChunks(
        placed.map((p) => p.id),
        (chunk, marks) =>
          ctx.storage.query<{ id: string; body: SqlValue }>({
            sql: `SELECT id, body FROM _agent_step WHERE id IN (${marks})`,
            params: chunk,
          }),
      )
    ).map((r) => [r.id, r.body]),
  );
  return placed.map((p) => ({ ...p, ...readBody(bodies.get(p.id) ?? null) }));
}

/**
 * [AGENT-25] The deletes that keep the lists within their limits once `token`'s step `adding` (its body) joins it: every
 * token's rows past keeping or that can't be placed; then this token's steps beyond the newest 2,500 and the oldest past
 * 100 MB of bodies (`adding`'s UTF-8 bytes counted first), `adding` itself never.
 */
export async function pruneSteps(ctx: CoreContext, token: string, adding: string): Promise<LocalMutation[]> {
  const now = ctx.clock.now();
  const all = await ctx.storage.query<{ id: string; token: SqlValue; seq: SqlValue; at: SqlValue; bytes: number }>({
    sql: 'SELECT id, token, seq, at, length(CAST(body AS BLOB)) AS bytes FROM _agent_step',
    params: [],
  });
  const placed = (r: (typeof all)[number]) => placeOf(r.seq) !== null && keptAge(r.at, now) !== null;
  const gone = all.filter((r) => !placed(r)).map((r) => r.id);
  const own = all
    .filter((r) => r.token === token && placed(r))
    .sort((a, b) => (placeOf(b.seq) as number) - (placeOf(a.seq) as number) || ordinal(b.id, a.id));
  let count = 1;
  let bytes = bytesOf(adding);
  const past = own.findIndex((r) => ++count > STEPS_KEPT || (bytes += r.bytes ?? 0) > BYTES_KEPT);
  if (past >= 0) gone.push(...own.slice(past).map((r) => r.id));
  return gone.map((id) => ({ type: 'delete', table: '_agent_step', id }));
}

/** [AGENT-25] A step leaving the list: taken back, or one that can't be ([CMD-46]). */
export const dropStep = (id: string): LocalMutation => ({ type: 'delete', table: '_agent_step', id });

/** [AGENT-25] [AGENT-30] Forgets token `token` (its random id): its steps and its rows of counts and answers, for good. */
export async function forgetToken(ctx: CoreContext, token: string): Promise<void> {
  const ops: LocalMutation[] = [];
  for (const table of ['_agent_step', '_agent_done'] as const)
    for (const { id } of await ctx.storage.query<{ id: string }>({
      sql: `SELECT id FROM ${table} WHERE token = ?`,
      params: [token],
    }))
      ops.push({ type: 'delete', table, id });
  if (ops.length) await ctx.storage.mutate(ops);
}
