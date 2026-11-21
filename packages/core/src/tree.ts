// Walking the task tree (R-09). `tasks_v` is the tree as readers see it (`ancestor_ids`, `depth`);
// `walkDown`/`walkUp` walk the stored rows in SQL where a write or the Trash needs rows `tasks_v`
// leaves out or would cost too much to build. Every walk is cycle-safe ([TREE-08]): sync can store a
// parent cycle that `maintenance()` hasn't repaired yet. `ancestorsOf` is `tasks_v`'s ancestors worked out in code
// from rows already read, for the schema (R-09c); a test holds the two equal on a cycle and past MAX_DEPTH.
// `chainUp` is that rule for one task, also under `movingBlock`; `topLevel` is where the tree starts (R-09d).
// A move, a new subtask or an import makes no task deeper than MAX_DEPTH ([TREE-01], Q80): `depthProblem` for the first
// two, `tooDeep` for an import; restore, undo and redo put back what was, unchecked (D21). `inTreeOrder` is the outline's
// order worked out in code from rows already read: the list's and Move to…'s (R-348).

import type { CoreContext } from './context';
import { groupBy } from './group-by';
import { taskIs } from './lifecycle';
import { inChunks } from './chunks';

/** The longest parent chain a walk follows; a deeper one is cut off, like a cycle ([TREE-08]), and a move, a new subtask or an import refuses to make one ([TREE-01]). */
export const MAX_DEPTH = 256;

/** [TREE-01] What a write refuses that would put a task more than MAX_DEPTH tasks down. */
export const TOO_DEEP = `Tasks can be nested at most ${MAX_DEPTH} levels deep.`;

/**
 * Whether the task `alias` is top level, where `tasks_v`'s tree starts: no parent, or a parent that
 * isn't live. A walk up that reaches none (a cycle, or past MAX_DEPTH) inherits nothing (R-09d).
 */
export function topLevel(alias: string): string {
  return `(${alias}.parent_id IS NULL OR NOT EXISTS (SELECT 1 FROM task q WHERE q.id = ${alias}.parent_id AND ${taskIs('live', 'q')}))`;
}

/**
 * A walk down the tree, for after `WITH RECURSIVE`: `name(root, id, d)` holds each task `start` selects
 * (with columns `root` and `id`, usually the same; an id with no task row is left out) and every task below it that
 * `child` admits, where `c` is the child and `w.d` the `deleted_at` of the task it is under. UNION ends a cycle: each
 * (root, id) is kept once. A step reads nothing of the parent but what it carries: on Evolu's tables, a step whose condition compared the child with its parent's row, joined by id (`c.deleted_at IS pt.deleted_at`) grew
 * quadratically (a Trash of 10,000 listed in 6.8 s; 13 times from 1,000 tasks to 4,000, under 2 now; B-85), so
 * `d` is read once, at the start.
 */
export function walkDown(name: string, start: string, child: string): string {
  return `${name}(root, id, d) AS (
    SELECT s.root, s.id, st.deleted_at FROM (${start}) s JOIN task st ON st.id = s.id
    UNION SELECT w.root, c.id, c.deleted_at FROM ${name} w JOIN task c ON c.parent_id = w.id WHERE ${child})`;
}

/**
 * A walk up the tree, for after `WITH RECURSIVE`: `name(start, id, depth)` holds each row `start`
 * selects (columns `start` and `id`) at depth 0 and every ancestor above it that `parent` admits, where
 * `t` is the ancestor, at most MAX_DEPTH levels up (depth tells the nearest; a cycle repeats until then).
 */
export function walkUp(name: string, start: string, parent: string): string {
  return `${name}(start, id, depth) AS (
    SELECT start, id, 0 FROM (${start})
    UNION SELECT w.start, t.id, w.depth + 1 FROM ${name} w JOIN task c ON c.id = w.id JOIN task t ON t.id = c.parent_id
      WHERE w.depth < ${MAX_DEPTH} AND ${parent})`;
}

/**
 * Each live task's ancestors, nearest first, exactly as `tasks_v.ancestor_ids` has them (R-09c): the
 * chain up to a top-level task (no parent, or a parent that isn't live), at most MAX_DEPTH long; a task
 * in a parent cycle, below one, or deeper has none ([TREE-08], [FILT-13]). `live` holds every live task.
 */
export function ancestorsOf(live: readonly { id: string; parent_id: string | null }[]): Map<string, string[]> {
  const parentOf = new Map(live.map((t) => [t.id, t.parent_id]));
  const isTop = (id: string) => {
    const p = parentOf.get(id) ?? null;
    return p === null || !parentOf.has(p);
  };
  const result = new Map<string, string[]>();
  for (const { id } of live) {
    const chain = chainUp(id, (at) => parentOf.get(at), isTop);
    if (chain) result.set(id, chain);
  }
  return result;
}

/**
 * `id`'s ancestors, nearest first, by `tasks_v`'s rule: up to a task `isTop` says is top level, at most
 * MAX_DEPTH of them; undefined in or below a cycle, deeper, or where `parentOf` doesn't know a parent.
 */
export function chainUp(
  id: string,
  parentOf: (id: string) => string | null | undefined,
  isTop: (id: string) => boolean,
): string[] | undefined {
  const chain: string[] = [];
  const seen = new Set([id]);
  for (let at = id; !isTop(at);) {
    const p = parentOf(at);
    if (p == null || seen.has(p) || chain.length === MAX_DEPTH) return undefined;
    chain.push(p);
    seen.add(p);
    at = p;
  }
  return chain;
}

/** How many tasks are above the live task `id` (MAX_DEPTH when the walk is cut there); null in or below a loop sync made. */
async function tasksAbove(ctx: CoreContext, id: string): Promise<number | null> {
  const [up] = await ctx.storage.query<{ d: number; n: number }>({
    sql: `WITH RECURSIVE ${walkUp('up', 'SELECT ? AS start, ? AS id', taskIs('live', 't'))} SELECT MAX(depth) AS d, COUNT(DISTINCT id) AS n FROM up`,
    params: [id, id],
  });
  const above = up?.d ?? 0;
  return (up?.n ?? 1) <= above ? null : above; // the walk met a task twice: a loop
}

/**
 * [TREE-01] TOO_DEEP when putting a new task, or the branch of `moving.id` (now under `moving.from`), under the live task
 * `parentId` would leave a task in it more than MAX_DEPTH tasks down and deeper than it is now; else null. A reorder, or a
 * move up, is never refused, and a parent in a loop sync made is the repair's ([TREE-09]).
 */
export async function depthProblem(
  ctx: CoreContext,
  parentId: string,
  moving: { id: string; from: string | null } | null,
): Promise<string | null> {
  if (moving) return blockDepthProblem(ctx, parentId, [moving]);
  const above = await tasksAbove(ctx, parentId);
  return above !== null && MAX_DEPTH - above - 1 < 0 ? TOO_DEEP : null;
}

/**
 * `depthProblem` for tasks moved under `parentId` together (B-103): the parent's depth read once, each old parent's once,
 * and the branches that would go deeper walked together, one query per `IN_CHUNK`, not three queries a task.
 */
export async function blockDepthProblem(
  ctx: CoreContext,
  parentId: string,
  moving: readonly { id: string; from: string | null }[],
): Promise<string | null> {
  const rest = moving.filter((m) => m.from !== parentId);
  if (!rest.length) return null;
  const above = await tasksAbove(ctx, parentId);
  if (above === null) return null;
  const nowOf = new Map<string | null, number | null>([[null, -1]]);
  for (const m of rest) if (!nowOf.has(m.from)) nowOf.set(m.from, await tasksAbove(ctx, m.from as string));
  const deeper = rest
    .filter((m) => {
      const now = nowOf.get(m.from) ?? null;
      return now !== null && above > now;
    })
    .map((m) => m.id); // the others go no deeper than they are
  if (!deeper.length) return null;
  const room = MAX_DEPTH - above - 1; // how far below a moved task its branch may reach
  if (room < 0) return TOO_DEEP;
  const heights = await inChunks(deeper, (chunk, marks) =>
    ctx.storage.query<{ h: number | null }>({
      sql: `WITH RECURSIVE down(id, depth, path) AS (
            SELECT id, 0, '/' || id || '/' FROM task WHERE id IN (${marks})
            UNION ALL SELECT c.id, d.depth + 1, d.path || c.id || '/' FROM down d JOIN task c ON c.parent_id = d.id
              WHERE ${taskIs('live', 'c')} AND instr(d.path, '/' || c.id || '/') = 0 AND d.depth <= ?)
          SELECT MAX(depth) AS h FROM down`,
      params: [...chunk, room],
    }),
  );
  return heights.some((r) => (r.h ?? 0) > room) ? TOO_DEEP : null;
}

/**
 * [TREE-01] The ids among `tasks` (an import's live tasks) with more than MAX_DEPTH tasks above them, counting only parents
 * among `tasks`, as readers count live ones; a task in or below a loop has no depth (the repair's, [TREE-09]).
 */
export function tooDeep(tasks: readonly { id: string; parent_id: string | null }[]): string[] {
  const parentOf = new Map(tasks.map((t) => [t.id, t.parent_id]));
  const depth = new Map<string, number>(); // NaN: in or below a loop
  for (const start of parentOf.keys()) {
    const chain: string[] = [];
    let base = -1; // the depth of the task above the chain: -1 above a top-level task
    for (let at: string | null | undefined = start; at != null && parentOf.has(at); at = parentOf.get(at)) {
      const known = depth.get(at);
      if (known !== undefined) {
        base = known;
        break;
      }
      if (chain.includes(at)) {
        base = NaN;
        break;
      }
      chain.push(at);
    }
    for (const id of chain.reverse()) depth.set(id, (base = base + 1));
  }
  return [...depth].filter(([, d]) => d > MAX_DEPTH).map(([id]) => id);
}

/**
 * R-348: `rows` in the outline's order, each with its depth: a row whose parent isn't among them stands at the top, each
 * followed by its children, siblings ordered by `siblings(depth)`. A row in a parent loop sync stored and the repair hasn't
 * fixed yet has no top, so it isn't reached ([TREE-08]). Walked with a stack: a branch MAX_DEPTH deep is no deep recursion.
 */
export function inTreeOrder<R extends { id: string; parent_id: string | null }>(
  rows: Iterable<R>,
  siblings: (depth: number) => (a: R, b: R) => number,
): { row: R; depth: number }[] {
  const all = [...rows];
  const ids = new Set(all.map((r) => r.id));
  const children = groupBy(all, (r) => (r.parent_id !== null && ids.has(r.parent_id) ? r.parent_id : null));
  const out: { row: R; depth: number }[] = [];
  const stack: { row: R; depth: number }[] = [];
  const pushChildren = (of: string | null, depth: number) => {
    const kids = (children.get(of) ?? []).sort(siblings(depth)); // the walk's own lists, sorted in place
    for (let i = kids.length - 1; i >= 0; i--) stack.push({ row: kids[i]!, depth }); // the first sibling on top: walked first
  };
  pushChildren(null, 0);
  for (let e = stack.pop(); e; e = stack.pop()) {
    out.push(e);
    pushChildren(e.row.id, e.depth + 1);
  }
  return out;
}
