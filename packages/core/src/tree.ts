// Walking the task tree (R-09). `tasks_v` is the tree as readers see it (`ancestor_ids`, `depth`);
// `walkDown`/`walkUp` walk the stored rows in SQL where a write or the Trash needs rows `tasks_v`
// leaves out or would cost too much to build. Every walk is cycle-safe ([TREE-08]): sync can store a
// parent cycle that `maintenance()` hasn't repaired yet. `ancestorsOf` is `tasks_v`'s ancestors worked out in code
// from rows already read, for the schema (R-09c); a test holds the two equal on a cycle and past MAX_DEPTH.
// `chainUp` is that rule for one task, also under `movingBlock`; `topLevel` is where the tree starts (R-09d).

import { taskIs } from './lifecycle';

/** The longest parent chain a walk follows; a deeper one is cut off, like a cycle ([TREE-08]). */
export const MAX_DEPTH = 256;

/**
 * Whether the task `alias` is top level, where `tasks_v`'s tree starts: no parent, or a parent that
 * isn't live. A walk up that reaches none (a cycle, or past MAX_DEPTH) inherits nothing (R-09d).
 */
export function topLevel(alias: string): string {
  return `(${alias}.parent_id IS NULL OR NOT EXISTS (SELECT 1 FROM task q WHERE q.id = ${alias}.parent_id AND ${taskIs('live', 'q')}))`;
}

/**
 * A walk down the tree, for after `WITH RECURSIVE`: `name(root, id)` holds each row `start` selects
 * (with columns `root` and `id`, usually the same) and every task below it that `child` admits, where
 * `c` is the child and `pt` the task it is under. UNION ends a cycle: each (root, id) is kept once.
 */
export function walkDown(name: string, start: string, child: string): string {
  return `${name}(root, id) AS (
    SELECT root, id FROM (${start})
    UNION SELECT w.root, c.id FROM ${name} w JOIN task pt ON pt.id = w.id JOIN task c ON c.parent_id = w.id WHERE ${child})`;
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
export function chainUp(id: string, parentOf: (id: string) => string | null | undefined, isTop: (id: string) => boolean): string[] | undefined {
  const chain: string[] = [];
  const seen = new Set([id]);
  for (let at = id; !isTop(at); ) {
    const p = parentOf(at);
    if (p == null || seen.has(p) || chain.length === MAX_DEPTH) return undefined;
    chain.push(p);
    seen.add(p);
    at = p;
  }
  return chain;
}
