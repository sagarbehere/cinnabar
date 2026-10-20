// Dragging tasks ([UI-18], [UI-19]): onto other rows to move them, onto a sidebar view to make them
// match it ([DROP-01]). The dragged tasks are pinned when the drag starts (ADR 055).
import { dropPreview, dropPreviewText, ESCAPE, formatKeys, isDropTarget, type CommandRegistry, type CoreContext, type Schema, type View, isManualSort } from '@cinnabar/core';
import type { TaskRow } from '@cinnabar/filter';
import { draggedSubtree, GHOST_OFFSET, listDropAt, taskOfKey, type ListRow, type RowData } from '@cinnabar/ui/logic';
import type { DragState } from './state/app-state';
import type { JobRun, Runner } from './runner';
import type { Target } from './target';
import { toastWordsFor } from './toast-words';


/** What the drag code reads from the store, and the entry points it runs through. */
export interface DragDeps {
  state: { drag: DragState | null; selection: readonly string[]; views: readonly View[]; rows: ReadonlyMap<string, TaskRow>; today: string };
  core: CoreContext;
  registry: CommandRegistry;
  platform: 'mac' | 'other';
  schema: () => Schema | null;
  view: () => View | undefined;
  listRows: () => ListRow[];
  navigable: () => string[];
  rowData: () => Map<string, RowData>;
  /** The drag's start, drop and cancel are jobs (ADR 055, R-153): each reads the selection the clicks before it left. */
  post: Runner['post'];
  enqueue: Runner['enqueue'];
  /** Inside a job: selecting a row; running a command, `on(ids)` the dragged tasks as its target (ADR 055). */
  selectNow: (key: string, mode: 'replace') => void;
  runNow: JobRun;
  on: (ids: readonly string[]) => Target;
}

/** What dropping the first dragged task on each sidebar view would do (the same rules as a drop). */
function dropTargets(d: DragDeps, ids: string[]): Record<string, { ok: boolean; text: string }> {
  const s = d.schema();
  const row = d.state.rows.get(ids[0] ?? '');
  const out: Record<string, { ok: boolean; text: string }> = {};
  if (!s || !row) return out;
  for (const v of d.state.views) {
    if (!isDropTarget(d.core, s, v)) {
      out[v.id] = { ok: false, text: '' };
      continue;
    }
    const plan = dropPreview(s, v, row);
    out[v.id] = !plan.ok
      ? { ok: false, text: '' }
      : { ok: true, text: dropPreviewText(plan, v.name, ids.length, toastWordsFor(d.state.today, s)) };
  }
  return out;
}

/**
 * The drag starts, in its turn: the selection if the row is part of it, else just that row, as the clicks queued
 * before it left them (a ⌘-click just before counts). The press that starts it has ended the entry row ([CMD-27]).
 */
export function startDrag(d: DragDeps, id: string, x: number, y: number): void {
  d.post(() => {
    const chosen = d.state.selection.includes(id) ? d.state.selection : [id];
    if (!d.state.selection.includes(id)) d.selectNow(id, 'replace');
    const ids = [...new Set(d.navigable().map(taskOfKey))].filter((x) => chosen.includes(x));
    const origin = d.listRows().find((r) => r.kind === 'task' && r.id === id);
    d.state.drag = {
      ids, rows: draggedSubtree(d.listRows(), ids), originDepth: origin?.kind === 'task' ? origin.depth : 0, startX: x, x, y,
      over: null, targets: dropTargets(d, ids),
    };
  }, 'Start the drag');
}

export type DragPoint = { viewId: string; x: number; y: number } | { gap: number; hovered: number; indent: number } | null;

/** [TREE-06] Whether the open view orders its rows itself (by fields), so a drop changes only the parent (R-72: `isManualSort`). */
function viewSorted(d: Pick<DragDeps, 'view'>): boolean {
  const view = d.view();
  return view !== undefined && !isManualSort(view);
}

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
      manual: !viewSorted(d), dragged: drag.rows, // [TREE-06]
    });
    drag.over = drop ? { kind: 'list', drop } : null;
  }
}

/** The drop, after the drag's start: on a row, or on a view ([DROP-01], the same path as "Move to…"); either acts on the dragged tasks. */
export function endDrag(d: DragDeps): Promise<void> {
  return d.enqueue(async () => {
    const drag = d.state.drag;
    d.state.drag = null;
    if (!drag?.over) return;
    if (drag.over.kind === 'list') {
      const { targetId, placement } = drag.over.drop;
      return d.runNow('task.dropOnTask', { args: { taskIds: drag.ids, targetId, placement }, target: d.on(drag.ids) });
    }
    d.state.selection = drag.ids;
    return d.runNow('task.moveTo', { args: { view: drag.over.viewId }, target: d.on(drag.ids) });
  }, 'Drop').then(() => undefined);
}

/** Esc, or a release over nothing: after the drag's start, so a drag still starting is cancelled too. */
export const cancelDrag = (d: DragDeps): void => d.post(() => void (d.state.drag = null), 'Cancel the drag');

function dragHint(d: DragDeps, over: DragState['over']) {
  const key = (id: string) => d.registry.keyOf(id, d.platform) ?? '';
  const cancels = { text: `${formatKeys(ESCAPE, d.platform)} cancels` }; // [CMD-07] as this platform shows it (ADR 102 decision 5)
  if (over?.kind !== 'list') return [{ text: 'Drop on a view to make the task match it' }, { text: 'faded views can’t infer a value' }, cancels];
  const parentTitle = over.drop.parentId ? (d.schema()?.filter.tasks?.titleOf(over.drop.parentId) ?? '') : null;
  return [
    { text: over.drop.parentId ? 'Nest under' : 'Move to the top level' },
    ...(parentTitle ? [{ text: parentTitle, strong: true, joined: true }] : []),
    { text: viewSorted(d) ? 'this view is sorted, so only the parent changes' : 'move left or right to change depth' },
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
