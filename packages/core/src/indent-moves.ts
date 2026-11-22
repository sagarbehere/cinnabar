// [CMD-08] Indent and Outdent over a selection, planned before anything moves (B-104): each task's new parent and
// place worked out once, then the tasks that go the same way moved as one block (`moveTasksTx`, B-103). One task at a
// time, each move read and keyed alone (about 8 queries a task), took 13 s for 2,000 and never ended for 10,000.
import type { CoreContext } from './context';
import { drawnAboveAll, drawnTimedAll, type DrawnRow } from './drawn';
import { siblingsOfEach, type Position } from './ordering';
import { descendantsOfAll, textOrNull } from './query';
import { liveRowsAheadTx } from './live-tasks';
import type { Tx } from './tx';

/** Tasks moved together under one parent, at one place: one `moveTasksTx`. */
export interface BlockMove {
  ids: string[];
  parent: string | null;
  position?: Position;
}

/**
 * [CMD-08] Where Indent puts each task of `block` (in its drawn or tree order): the last child of the nearest task above it
 * at its level that isn't moving, in its group (`drawn`, ADR 166), or with no list (the agent) of the stored sibling
 * before it that isn't moving, as one move at a time found once the ones before it had gone. Consecutive tasks under
 * the same new parent are one block, appended in their order, so B and C indented under A stay in order. Null when a
 * task has none above: the operation refuses the whole step, before anything moves.
 */
export async function indentMoves(
  tx: Tx,
  ctx: CoreContext,
  block: readonly string[],
  drawn: readonly DrawnRow[] | undefined,
): Promise<BlockMove[] | null> {
  // [VIEW-20] A task in the "At a set time" section is drawn by its time, not its place: it goes under the sibling above it in the tree.
  // Every task of the block counts as moving in the tree's order too (review N1 of e5399a9), and one pass finds them (N2, B-104).
  const timedIds = drawn ? drawnTimedAll(drawn) : new Set<string>();
  const timed = block.filter((id) => timedIds.has(id));
  const inTree = !drawn || timed.length ? await storedAbove(tx, ctx, block) : new Map<string, string | null>();
  const above = drawn
    ? new Map([...(await drawnAbove(ctx, block, drawn)), ...timed.map((id) => [id, inTree.get(id) ?? null] as const)])
    : inTree;
  const moves: BlockMove[] = [];
  for (const id of block) {
    const parent = above.get(id) ?? null;
    if (parent === null) return null;
    const last = moves.at(-1);
    if (last?.parent === parent) last.ids.push(id);
    else moves.push({ ids: [id], parent });
  }
  return moves;
}

/** The task drawn above each, not one moving nor under one: a flat view can draw a subtask above its parent (review F1 of a15cb5f). */
async function drawnAbove(
  ctx: CoreContext,
  block: readonly string[],
  drawn: readonly DrawnRow[],
): Promise<Map<string, string | null>> {
  return drawnAboveAll(drawn, new Set([...block, ...(await descendantsOfAll(ctx, block))]));
}

/** The stored sibling before each that isn't moving: every parent's siblings read together (`siblingsOfEach`), as this step's writes leave them. */
async function storedAbove(tx: Tx, ctx: CoreContext, block: readonly string[]): Promise<Map<string, string | null>> {
  const moving = new Set(block);
  const above = new Map<string, string | null>();
  const parents = new Set((await liveRowsAheadTx(tx, ctx, block)).map((r) => textOrNull(r.parent_id)));
  for (const siblings of (await siblingsOfEach(tx, ctx, [...parents])).values()) {
    let before: string | null = null;
    for (const s of siblings) {
      if (moving.has(s.id)) above.set(s.id, before);
      else before = s.id;
    }
  }
  return above;
}

/**
 * [CMD-08] Where Outdent puts each task of `block`: a sibling of its parent, right after it, in their drawn order (ADR
 * 166). The tasks of one parent are one block after it; the parents are taken last first, as one move at a time placed
 * the last task first. Null when a task is at the top level already: the operation refuses the whole step, before
 * anything moves.
 */
export async function outdentMoves(tx: Tx, ctx: CoreContext, block: readonly string[]): Promise<BlockMove[] | null> {
  const parentOf = new Map((await liveRowsAheadTx(tx, ctx, block)).map((r) => [String(r.id), textOrNull(r.parent_id)]));
  const children = new Map<string, string[]>();
  for (const id of block) {
    const parent = parentOf.get(id) ?? null;
    if (parent === null) return null;
    const under = children.get(parent);
    if (under) under.push(id);
    else children.set(parent, [id]);
  }
  const grandparentOf = new Map(
    (await liveRowsAheadTx(tx, ctx, [...children.keys()])).map((r) => [String(r.id), textOrNull(r.parent_id)]),
  );
  return [...children]
    .reverse()
    .map(([parent, ids]) => ({ ids, parent: grandparentOf.get(parent) ?? null, position: { after: parent } }));
}
