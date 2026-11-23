// Order keys and sibling order, for every ordered table ([TREE-05], ADR 081, Q26): the one place
// keys are made and compared. A position is (key, id); new keys carry a suffix from their row's id,
// so two devices adding at the same spot don't make twins, and twins that exist are re-keyed before
// anything is inserted between them.
import { drawnOrder, type DrawnRow } from './drawn';
import { ordinal } from '@cinnabar/filter';
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { CoreError, type CoreContext } from './context';
import { lifecycleOf, taskIs } from './lifecycle';
import { chainUp, topLevel, walkUp } from './tree';
import type { Tx } from './tx';
import { inChunks } from './chunks';

/** Where a row goes among its siblings: a task among a parent's children, a view in its section, a group among groups. */
export type Position = 'first' | 'last' | { before: string } | { after: string };

/** Anything ordered: a row with its key and id. */
export interface Ordered {
  id: string;
  order_key: string;
}

/** [TREE-05] Drawn order: by key, then by id for twins. */
export const compareOrder = (a: Ordered, b: Ordered): number =>
  ordinal(a.order_key, b.order_key) || ordinal(a.id, b.id);

/** The library's digits (base 62, in character order). */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Four digits derived from a row's id (FNV-1a): the same for that row, different between rows. The last is never 0, so a key ending in it stays valid. */
function suffixOf(id: string): string {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += DIGITS[h % 62];
    h = Math.floor(h / 62);
  }
  return out + DIGITS[1 + (h % 61)];
}

/**
 * A key strictly between `prev` and `next` (either null for an end) for the row `id`: the library's
 * key plus the row's suffix. When that key is a prefix of `next`, the suffix could reach past it, so
 * the search steps closer to `next` until it fits.
 */
export function keyBetween(prev: string | null, next: string | null, id: string): string {
  const suffix = suffixOf(id);
  let key = generateKeyBetween(prev, next);
  for (;;) {
    const candidate = key + suffix;
    if (next === null || candidate < next) return candidate;
    key = generateKeyBetween(key, next);
  }
}

/**
 * [TREE-05] [EXP-09] Why a stored key can't be used to make a key beside it, or null: a key of the library's digits only,
 * which the library takes as a neighbour on either side (Q44). Sync, an import or another version can store anything (§4 rule 3).
 */
export function orderKeyProblem(key: string): string | null {
  // The library checks a key's head, not its tail: a character outside its digits ("a  ") passes, and keys made beside it don't
  if ([...key].some((c) => !DIGITS.includes(c))) return `Its order key “${key}” can’t be read.`;
  try {
    generateKeyBetween(key, null);
    generateKeyBetween(null, key);
    return null;
  } catch {
    return `Its order key “${key}” can’t be read.`;
  }
}

/** [TREE-05] A stored key to build beside, or null when it is missing or can't be read: either way, as if absent (Q44, ADR 124). */
export const readableKey = (key: unknown): string | null =>
  typeof key === 'string' && orderKeyProblem(key) === null ? key : null;

/** [TREE-05] The last of `keys` (in drawn order) that can be read: what a new row is appended after (Q44). */
export const lastReadableKey = (keys: readonly unknown[]): string | null =>
  keys.map(readableKey).findLast((k) => k !== null) ?? null;

/** A key after `last` (null when there is nothing yet), for the row `id`. */
export const appendKey = (last: string | null, id: string): string => keyBetween(last, null, id);

/** [VIEW-02] Keys for `n` rows seeded the same on every device, in order: no suffix, since every device must write the same. */
export const seedKeys = (n: number): string[] => generateNKeysBetween(null, null, n);

/**
 * [TREE-05] A parent's live children in drawn order, as they will be once `tx` is applied: the
 * stored siblings with the transaction's own task writes laid over them, so a task moved or created
 * earlier in the same step is seen where it went (ADR 081).
 */
export async function siblingsOf(
  tx: Tx,
  ctx: Pick<CoreContext, 'storage'>,
  parentId: string | null,
): Promise<Ordered[]> {
  return (await siblingsOfEach(tx, ctx, [parentId])).get(parentId) ?? [];
}

const ORDER_COLUMNS = 'id, parent_id, order_key, isDeleted, purged_at';

/**
 * [TREE-05] `siblingsOf` for each of `parents`, read together (ADR 200 decision 36): the top level's children in one query,
 * the others' in one query per `IN_CHUNK` of parents, the step's own rows from elsewhere likewise, never one read a parent.
 */
export async function siblingsOfEach(
  tx: Tx,
  ctx: Pick<CoreContext, 'storage'>,
  parents: readonly (string | null)[],
): Promise<Map<string | null, Ordered[]>> {
  const wanted = new Set(parents);
  const written = tx.written('task');
  const under = [...wanted].filter((p): p is string => p !== null);
  const stored = [
    ...(wanted.has(null)
      ? await ctx.storage.query({
          sql: `SELECT ${ORDER_COLUMNS} FROM task WHERE ${taskIs('live')} AND parent_id IS NULL`,
          params: [],
        })
      : []),
    ...(await inChunks(under, (chunk, marks) =>
      ctx.storage.query({
        sql: `SELECT ${ORDER_COLUMNS} FROM task WHERE ${taskIs('live')} AND parent_id IN (${marks})`,
        params: chunk,
      }),
    )),
  ];
  const rows = new Map<string, Record<string, unknown>>(stored.map((r) => [String(r.id), r]));
  // Rows this step changed that weren't siblings when stored may have become siblings now.
  const elsewhere = [...written.entries()].filter(([id, w]) => !w.created && !rows.has(id)).map(([id]) => id);
  for (const r of await inChunks(elsewhere, (chunk, marks) =>
    ctx.storage.query({ sql: `SELECT ${ORDER_COLUMNS} FROM task WHERE id IN (${marks})`, params: chunk }),
  ))
    rows.set(String(r.id), r);
  for (const [id, w] of written) rows.set(id, { ...rows.get(id), ...w.values, id });
  const out = new Map<string | null, Ordered[]>([...wanted].map((p) => [p, []]));
  for (const r of rows.values()) {
    const sibs = out.get(typeof r.parent_id === 'string' ? r.parent_id : null);
    if (sibs && lifecycleOf(r) === 'live' && r.order_key != null)
      sibs.push({ id: String(r.id), order_key: String(r.order_key) });
  }
  for (const sibs of out.values()) sibs.sort(compareOrder);
  return out;
}

/** Where a task is to go: under `parent`, at `position` (the task itself, `id`, is left out of its siblings). */
export interface TaskPlace {
  parent: string | null;
  position: Position;
  id: string;
}

/**
 * [TREE-05] [TREE-07] The key for a task at its place. An insert between two siblings with the same
 * key first gives the later twins new keys, in order, so the task lands between them (Q26).
 */
export async function taskPositionKey(tx: Tx, ctx: CoreContext, place: TaskPlace): Promise<string> {
  const [key] = await blockPositionKeys(tx, ctx, { parent: place.parent, position: place.position, ids: [place.id] });
  return key as string;
}

/**
 * B-103: keys for `ids`, in their order, placed together at `position` among `parent`'s children, the siblings read once
 * (the block's own left out): `taskPositionKey` for each after the one before, without a read of the siblings a task.
 */
export async function blockPositionKeys(
  tx: Tx,
  ctx: Pick<CoreContext, 'storage'>,
  place: { parent: string | null; position: Position; ids: readonly string[] },
): Promise<string[]> {
  return keysAmong(tx, 'task', await siblingsOf(tx, ctx, place.parent), place);
}

/**
 * ADR 200 decision 36: `blockPositionKeys` for several blocks, one under each parent (the map's key), all at `position`, every
 * parent's children read together (`siblingsOfEach`); the keys by id.
 */
export async function blocksPositionKeys(
  tx: Tx,
  ctx: Pick<CoreContext, 'storage'>,
  blocks: ReadonlyMap<string | null, readonly string[]>,
  position: Position,
): Promise<Map<string, string>> {
  const sibsOf = await siblingsOfEach(tx, ctx, [...blocks.keys()]);
  const keys = new Map<string, string>();
  for (const [parent, ids] of blocks)
    (await keysAmong(tx, 'task', sibsOf.get(parent) ?? [], { position, ids })).forEach((k, i) => keys.set(ids[i]!, k));
  return keys;
}

/** The ordered tables: a task among its parent's children, a view in its section, a sidebar group among groups (ADR 218). */
export type OrderedTable = 'task' | 'view' | 'sidebar_group';

/**
 * [TREE-05] [DATA-66] The keys of a block at its place among `siblings` of `table`, in drawn order (as `siblingsOf` reads
 * a task's, `sectionViews` and `groupViews` a view's; the block's own left out here): the one maker of a key between neighbours.
 */
async function keysAmong(
  tx: Tx,
  table: OrderedTable,
  siblings: readonly Ordered[],
  place: { position: Position; ids: readonly string[] },
): Promise<string[]> {
  const moving = new Set(place.ids);
  const sibs = siblings.filter((s) => !moving.has(s.id));
  const at = insertionIndex(sibs, place.position);
  const kept = keptKeys(siblings, sibs, at, place.ids);
  if (kept) return kept;
  // Q44: a neighbour whose key doesn't read counts as missing: the key is made between the readable ones around it.
  let prev = lastReadableKey(sibs.slice(0, at).map((s) => s.order_key));
  const next = readableKey(sibs.slice(at).find((s) => readableKey(s.order_key) !== null)?.order_key);
  const upper = prev !== null && prev === next ? await rekeyTwins(tx, table, sibs, at) : next;
  return place.ids.map((id) => (prev = keyBetween(prev, upper, id)));
}

/**
 * [TREE-06] ADR 229 decision 4: a block already where it is asked to go, in that order, keeps its keys, so a move there
 * writes nothing (named "before" the next row or "after" the one above alike); null when it isn't there.
 */
function keptKeys(
  siblings: readonly Ordered[],
  sibs: readonly Ordered[],
  at: number,
  ids: readonly string[],
): string[] | null {
  const asked = [...sibs.slice(0, at).map((s) => s.id), ...ids, ...sibs.slice(at).map((s) => s.id)];
  if (asked.length !== siblings.length || siblings.some((s, i) => s.id !== asked[i])) return null;
  const keyOf = new Map(siblings.map((s) => [s.id, s.order_key]));
  return ids.map((id) => keyOf.get(id) as string); // every id is among the siblings: `asked` is their order
}

/** [DATA-66] The key of the row `id` of `table` at `position` among `siblings`: `keysAmong` for one row. */
export const keyAmong = async (
  tx: Tx,
  table: OrderedTable,
  siblings: readonly Ordered[],
  place: { id: string; position: Position },
): Promise<string> =>
  (await keysAmong(tx, table, siblings, { position: place.position, ids: [place.id] }))[0] as string; // one id, one key

/**
 * Gives the twins from `sibs[at]` on (the siblings sharing its key) new keys between that key and the
 * next larger one, in their drawn order, and returns the first. A re-key writes `order_key` (and
 * `updated_by`), not `parent_id` (nor a view's `sidebar_group_id`): it isn't a move, and writing the parent again would undo a
 * move another device made meanwhile.
 */
async function rekeyTwins(tx: Tx, table: OrderedTable, sibs: readonly Ordered[], at: number): Promise<string> {
  const twin = (sibs[at] as Ordered).order_key;
  let end = at;
  while (sibs[end]?.order_key === twin) end++;
  const upper = readableKey(sibs.slice(end).find((s) => readableKey(s.order_key) !== null)?.order_key); // Q44
  const keys: string[] = [];
  for (const t of sibs.slice(at, end)) {
    keys.push(keyBetween(keys.at(-1) ?? twin, upper, t.id));
    await tx.update(table, t.id, { order_key: keys.at(-1) as string }, { replan: true }); // the block move may place it later in this step (ADR 157)
  }
  return keys[0] as string;
}

/** Where `position` falls among `sibs`: the index the new row takes. */
function insertionIndex(sibs: readonly Ordered[], position: Position): number {
  if (position === 'last') return sibs.length;
  if (position === 'first') return 0;
  const anchor = 'before' in position ? position.before : position.after;
  const i = sibs.findIndex((s) => s.id === anchor);
  if (i === -1) throw new CoreError('That position refers to something that isn’t beside it.');
  return 'before' in position ? i : i + 1;
}

/**
 * Tasks moved together (ADR 081): those of `ids` with no ancestor among them, whatever order they were selected in, in
 * the order the list draws them (`drawn`, ADR 166), those it doesn't draw after; with no list (the agent), in tree order.
 * A selected subtask of a selected task moves with it ([TREE-02]).
 */
export async function movingBlock(
  ctx: CoreContext,
  ids: readonly string[],
  drawn?: readonly DrawnRow[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await ctx.storage.query<{ id: string; parent_id: string | null; order_key: string; top: number }>({
    sql: `WITH RECURSIVE ${walkUp('up', `SELECT id AS start, id FROM task WHERE id IN (${ids.map(() => '?').join(', ')})`, taskIs('live', 't'))}
          SELECT id, parent_id, order_key, ${topLevel('t')} AS top FROM task t WHERE id IN (SELECT id FROM up)`,
    params: [...ids],
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Root to task, by tasks_v's rule: a task in or below a cycle sync made, or too deep, has no ancestors ([TREE-08]).
  const chainOf = (id: string): Ordered[] => {
    const up =
      chainUp(
        id,
        (at) => byId.get(at)?.parent_id,
        (at) => byId.get(at)?.top === 1,
      ) ?? [];
    return [...up]
      .reverse()
      .concat(id)
      .map((a) => byId.get(a) as Ordered);
  };
  const selected = new Set(ids);
  const chains = [...selected].filter((id) => byId.has(id)).map(chainOf);
  const block = chains
    .filter((c) => !c.slice(0, -1).some((a) => selected.has(a.id)))
    .sort(compareChains)
    .map((c) => (c.at(-1) as Ordered).id);
  return drawn ? drawnOrder(drawn, block) : block;
}

/** Tree order of two root-to-task chains: by their first differing step; an ancestor before its subtasks. */
function compareChains(a: readonly Ordered[], b: readonly Ordered[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = compareOrder(a[i] as Ordered, b[i] as Ordered);
    if (c !== 0) return c;
  }
  return a.length - b.length;
}
