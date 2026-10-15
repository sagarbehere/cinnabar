// Dragging tasks ([UI-18], [UI-19]): onto other rows to move them, onto a sidebar view to make them
// match it ([DROP-01]). The dragged tasks are pinned when the drag starts (ADR 055).
import { ESCAPE, formatKeys, type CommandRegistry, type Schema, type View } from '@cinnabar/core';
import { draggedSubtree, GHOST_OFFSET, listDropAt, taskOfKey, type ListDrop, type ListRow, type RowData } from '@cinnabar/ui/logic';

export interface DragState {
  ids: string[];
  rows: Set<string>;
  originDepth: number;
  startX: number;
  x: number;
  y: number;
  over: null | { kind: 'list'; drop: ListDrop } | { kind: 'view'; viewId: string; x: number; y: number };
  targets: Record<string, { ok: boolean; text: string }>;
}

/** What the drag code reads from the store, and the entry points it runs through. */
export interface DragDeps {
  state: { drag: DragState | null; entry: unknown; selection: readonly string[] };
  registry: CommandRegistry;
  platform: 'mac' | 'other';
  schema: () => Schema | null;
  view: () => View | undefined;
  listRows: () => ListRow[];
  navigable: () => string[];
  rowData: () => Map<string, RowData>;
  /** The queued selection change (ADR 055). */
  select: (key: string, mode: 'replace') => void;
  /** What dropping the dragged tasks on each sidebar view would do. */
  dropTargets: (ids: string[]) => Record<string, { ok: boolean; text: string }>;
  /** Runs a command on the dragged tasks, queued with them as its target. */
  run: (id: string, args: unknown, ids: string[]) => Promise<void>;
  /** Queues setting the selection to the dropped tasks. */
  selectTasks: (ids: string[]) => void;
}

/** The drag starts: the selection if the row is part of it, else just that row (selected, in order with other clicks). */
export function startDrag(d: DragDeps, id: string, x: number, y: number): void {
  d.state.entry = null; // [CMD-27] a drag ends the entry
  const chosen = d.state.selection.includes(id) ? d.state.selection : [id];
  if (!d.state.selection.includes(id)) d.select(id, 'replace');
  const ids = [...new Set(d.navigable().map(taskOfKey))].filter((x) => chosen.includes(x));
  const origin = d.listRows().find((r) => r.kind === 'task' && r.id === id);
  d.state.drag = {
    ids, rows: draggedSubtree(d.listRows(), ids), originDepth: origin?.kind === 'task' ? origin.depth : 0, startX: x, x, y,
    over: null, targets: d.dropTargets(ids),
  };
}

export type DragPoint = { viewId: string; x: number; y: number } | { gap: number; hovered: number; indent: number } | null;

/** The pointer moved: over a sidebar view (its link's box), over the list (gap and row), or elsewhere. */
export function dragOver(d: DragDeps, x: number, y: number, target: DragPoint): void {
  const drag = d.state.drag;
  if (!drag) return;
  drag.x = x;
  drag.y = y;
  if (!target) drag.over = null;
  else if ('viewId' in target) drag.over = drag.targets[target.viewId]?.ok ? { kind: 'view', ...target } : null;
  else {
    const drop = listDropAt(d.listRows(), {
      gap: target.gap, hovered: target.hovered, depth: drag.originDepth + Math.round((x - drag.startX) / target.indent),
      manual: d.view()?.sort.kind !== 'fields', dragged: drag.rows, // [TREE-06]
    });
    drag.over = drop ? { kind: 'list', drop } : null;
  }
}

/** The drop: on a row, or on a view ([DROP-01], the same path as "Move to…"); either acts on the dragged tasks. */
export function endDrag(d: DragDeps): Promise<void> {
  const drag = d.state.drag;
  d.state.drag = null;
  if (!drag?.over) return Promise.resolve();
  if (drag.over.kind === 'list') {
    const { targetId, placement } = drag.over.drop;
    return d.run('task.dropOnTask', { taskIds: drag.ids, targetId, placement }, drag.ids);
  }
  d.selectTasks(drag.ids);
  return d.run('task.moveTo', { view: drag.over.viewId }, drag.ids);
}

function dragHint(d: DragDeps, over: DragState['over']) {
  const key = (id: string) => {
    const k = d.registry.all().find((c) => c.id === id)?.keys?.[0];
    return k ? formatKeys(k.keys, d.platform) : '';
  };
  const cancels = { text: `${formatKeys(ESCAPE, d.platform)} cancels` }; // [CMD-07] as this platform shows it (ADR 102 decision 5)
  if (over?.kind !== 'list') return [{ text: 'Drop on a view to make the task match it' }, { text: 'faded views can’t infer a value' }, cancels];
  const parentTitle = over.drop.parentId ? (d.schema()?.filter.tasks?.titleOf(over.drop.parentId) ?? '') : null;
  return [
    { text: over.drop.parentId ? 'Nest under' : 'Move to the top level' },
    ...(parentTitle ? [{ text: parentTitle, strong: true, joined: true }] : []),
    { text: d.view()?.sort.kind === 'fields' ? 'this view is sorted, so only the parent changes' : 'move left or right to change depth' },
    // arch-exception(command-id-list): the commands whose keys the hint shows ([UI-19]), not behaviour keyed by id
    { text: `keyboard: ${['task.indent', 'task.outdent', 'task.moveUp', 'task.moveDown'].map(key).join(' ')}` },
    cancels,
  ];
}

/** The ghost that follows the pointer: the first dragged task's title and chips, and how many are dragged. */
function ghost(d: DragDeps, drag: DragState) {
  const data = d.rowData().get(drag.ids[0] ?? '');
  return { title: data?.title ?? '…', chips: data?.chips ?? [], count: drag.ids.length, x: drag.x + GHOST_OFFSET.x, y: drag.y + GHOST_OFFSET.y };
}

/** What the drag draws: the ghost, the callout over a view, the hint, and the list's and sidebar's marks. */
export function dragView(d: DragDeps) {
  const drag = d.state.drag;
  if (!drag) return null;
  const over = drag.over;
  const onList = over?.kind === 'list' ? over.drop : null;
  const onView = over?.kind === 'view' ? over : null;
  return {
    ghost: ghost(d, drag),
    callout: onView ? { text: drag.targets[onView.viewId]?.text ?? '', x: onView.x, y: onView.y } : null,
    hint: dragHint(d, over),
    list: { rows: drag.rows, line: onList?.line ?? null, newParentId: onList?.parentId ?? null },
    sidebar: { targets: Object.fromEntries(Object.entries(drag.targets).map(([k, v]) => [k, v.ok])), overId: onView?.viewId ?? null },
  };
}
