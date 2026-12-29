// Dragging tasks ([UI-18], [UI-19]): onto other rows to move them, onto a sidebar view to make them
// match it ([DROP-01]). The dragged tasks are decided in the drag's first job, from the selection then (ADR 055).
import {
  groupDropOf,
  groupDropText,
  groupDropKind,
  groupValueAfter,
  groupValueNow,
  DRAG_KEYS,
  toastWordsFor,
  dropPreview,
  quotedTitle,
  dropPreviewText,
  isDropTarget,
  ordersByHand,
  type CoreContext,
  type Schema,
  type View,
  type DecodedTask,
} from '@cinnabar/core';
import {
  draggedSubtree,
  GHOST_OFFSET,
  listDropAt,
  taskOfKey,
  type ListDrop,
  type ListRow,
  type RowData,
} from '@cinnabar/ui/logic';
import type { DragPoint, DragState } from './state/app-state';
import type { JobRun, Runner } from './runner';
import type { Target } from './target';

/** What the drag code reads from the store, and the entry points it runs through. */
export interface DragDeps {
  state: {
    drag: DragState | null;
    selection: readonly string[];
    views: readonly View[];
    rows: ReadonlyMap<string, DecodedTask>;
    today: string;
    phone: boolean;
  };
  core: CoreContext;
  /** [UI-61] A key as shown, a command's or a `keys:…`: the store's one formatter, nothing while the glyphs are hidden ([UI-86]). */
  keyOf: (id: string) => string | undefined;
  /** [UI-86] Whether key glyphs show now: the hint's keys go while they don't. */
  keyGlyphs: () => boolean;
  schema: () => Schema | null;
  view: () => View | undefined;
  listRows: () => ListRow[];
  navigable: () => string[];
  /** [CMD-61] The rows held after a repeating task's completion: nothing drops on, beside or into them. */
  held: () => ReadonlySet<string>;
  rowData: () => Map<string, RowData>;
  /** The decision of what a drag moves, and its drop, are jobs (ADR 055, R-153): they read the selection the clicks before them left. */
  post: Runner['post'];
  enqueue: Runner['enqueue'];
  /** Inside a job: selecting a row; running a command, `on(ids)` the dragged tasks as its target (ADR 055). */
  selectNow: (key: string, mode: 'replace') => void;
  runNow: JobRun;
  on: (ids: readonly string[]) => Target;
  /** Inside a job: these tasks' rows loaded, if they aren't (the first dragged, which may be out of view: review F1 of 1508bd9). */
  loadRows: (ids: readonly string[]) => Promise<void>;
  /** [CMD-55] ADR 212's amendment (b): a group a drop lands in, unfolded (`folding.ts`). */
  unfoldGroup: (group: string) => Promise<void>;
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
      : { ok: true, text: dropPreviewText(plan, v.name, ids.length, toastWordsFor(d.core.clock, s)) };
  }
  return out;
}

/**
 * The drag starts at once, as a gesture: the pressed row follows the pointer, and the keys go to the drag. Which
 * tasks it drags is decided in its turn (ADR 055): the selection if the row is part of it, else just that row, as
 * the clicks queued before it left them (a ⌘-click just before counts); the sidebar's targets with it. The press that
 * starts it has ended the entry row ([CMD-27]).
 */
function startDrag(d: DragDeps, id: string, x: number, y: number): void {
  const origin = d.listRows().find((r) => r.kind === 'task' && r.id === id);
  d.state.drag = {
    ids: [id],
    rows: draggedSubtree(d.listRows(), [id]),
    originDepth: origin?.kind === 'task' ? origin.depth : 0,
    startX: x,
    x,
    y,
    over: null,
    targets: {},
  };
  const drag = d.state.drag; // the reactive one, which the drop holds too
  d.post(async () => {
    if (drag.cancelled) return;
    const chosen = new Set(d.state.selection.includes(id) ? d.state.selection : [id]); // P1: a set, never a scan per row
    const ids = [...new Set(d.navigable().map(taskOfKey))].filter((x) => chosen.has(x));
    if (!ids.length) {
      // a refresh took the row away meanwhile: no drag, nor its drop
      drag.cancelled = true;
      if (d.state.drag === drag) d.state.drag = null;
      return;
    }
    if (!d.state.selection.includes(id)) d.selectNow(id, 'replace');
    await d.loadRows(ids.slice(0, 1)); // the previews judge the first dragged, in view or not (R-319 keeps only rows in view)
    if (drag.cancelled) return;
    Object.assign(drag, { ids, rows: draggedSubtree(d.listRows(), ids), targets: dropTargets(d, ids), decided: true });
    drag.over = overAt(d, drag, drag.x, drag.point ?? null); // what the pointer was over, for the tasks decided: a view that takes them, a row outside them
  }, 'Decide what the drag moves');
}

export type { DragPoint } from './state/app-state';

/**
 * [VIEW-18] ADR 212, ADR 266: whether the open view is grouped by a choice property or a date, whose headings (and, sorted by
 * fields, another group's rows) take a drop that sets the value.
 */
const headingDrops = (d: DragDeps): boolean => {
  const v = d.view();
  const s = d.schema();
  return !!v && !!s && groupDropKind(v, s.filter) !== undefined;
};

/** Where a drag at `x` over `target` would drop, for the tasks it drags as far as they are decided. */
function overAt(d: DragDeps, drag: DragState, x: number, target: DragPoint): DragState['over'] {
  if (!target) return null;
  if ('viewId' in target) return !drag.decided || drag.targets[target.viewId]?.ok ? { kind: 'view', ...target } : null; // undecided: the decision rechecks it
  const drop = listDropAt(d.listRows(), {
    gap: target.gap,
    hovered: target.hovered,
    depth: drag.originDepth + Math.round((x - drag.startX) / target.indent),
    byHand: ordersByHand(d.view()),
    dragged: drag.rows,
    ids: new Set(drag.ids), // [TREE-06] R-234: the one answer; [VIEW-20] the tasks picked up
    headingDrops: headingDrops(d), // [TREE-06] ADR 212: a choice property's heading takes a drop
  });
  if (!drop) return null;
  const held = d.held(); // [CMD-61] a held row is inert: no drop beside it, nor into it, nor its value taken (review F1 of d32a9c0)
  const over = d.listRows()[target.hovered];
  const onHeld = drop.heading !== undefined && over?.kind === 'task' && held.has(over.id); // a value-only drop names no task
  return onHeld || held.has(drop.targetId) || (drop.parentId !== null && held.has(drop.parentId))
    ? null
    : { kind: 'list', drop };
}

/** The pointer moved: over a sidebar view (its link's box), over the list (gap and row), or elsewhere. */
function dragOver(d: DragDeps, x: number, y: number, target: DragPoint): void {
  const drag = d.state.drag;
  if (!drag) return;
  Object.assign(drag, { x, y, point: target, over: overAt(d, drag, x, target) });
}

/**
 * The drop: where the pointer was released, as drawn then; a job after the decision of what the drag moves. On a
 * row, or on a view ([DROP-01], the same path as "Move to…"); either acts on the dragged tasks.
 */
function endDrag(d: DragDeps): Promise<void> {
  const drag = d.state.drag;
  d.state.drag = null;
  if (!drag) return Promise.resolve();
  return d
    .enqueue(async () => {
      const over = drag.over; // as the decision before this job left it
      if (drag.cancelled || !over) return;
      if (over.kind === 'list') {
        const { targetId, placement, group, heading } = over.drop;
        if (group !== undefined) await d.unfoldGroup(group); // [CMD-55] the dropped tasks are shown where they land
        if (heading && group !== undefined)
          return d.runNow('task.dropOnGroup', { args: { taskIds: drag.ids, group }, target: d.on(drag.ids) }); // [TREE-06] ADR 212: the value only
        return d.runNow('task.dropOnTask', {
          args: { taskIds: drag.ids, targetId, placement, ...(group === undefined ? {} : { group }) },
          target: d.on(drag.ids),
        }); // [VIEW-18] ADR 212
      }
      d.state.selection = drag.ids;
      return d.runNow('task.moveTo', { args: { view: over.viewId }, target: d.on(drag.ids) });
    }, 'Drop')
    .then(() => undefined);
}

/** Esc, or the pointer lost: at once; a decision still queued for it then does nothing. */
function cancelDrag(d: DragDeps): void {
  if (d.state.drag) d.state.drag.cancelled = true;
  d.state.drag = null;
}

/** [TREE-06] ADR 212: what a drop on a group's heading changes: sorted by fields, the sort places it; by hand (an empty group with no task above it, (a)), it stays where it is. */
const headingDropWords = (d: DragDeps): string => {
  const v = d.view();
  const s = d.schema();
  const changes = v && s && groupDropKind(v, s.filter) === 'date' ? 'only its date changes' : 'only its value changes'; // ADR 266 decision 6
  return ordersByHand(v) ? changes : `${changes}; the sort places it`;
};

/**
 * [UI-19] [UI-115] A drag's hint's last part, any drag's (R-520): its cancel key, declared once, through the one formatter
 * ([CMD-07], ADR 165, R-281); [UI-86] none after a touch.
 */
export const cancelHint = (d: Pick<DragDeps, 'keyOf' | 'keyGlyphs'>): { text: string }[] =>
  d.keyGlyphs() ? [{ text: `${d.keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`) ?? ''} cancels` }] : [];

/**
 * [VIEW-18] ADR 229 decision 3: dropped between a group's rows, the value the first dragged task will hold, in the toast's
 * words ("Priority → P2"), by the rule the drop writes by (`groupValueAfter`: its own, or what its new parent passes
 * down); nothing when it keeps its value, or ungrouped.
 */
function valueHint(d: DragDeps, drop: ListDrop): { text: string }[] {
  const s = d.schema();
  const task = d.state.rows.get(d.state.drag?.ids[0] ?? '');
  const into = s && drop.group !== undefined ? groupDropOf(s, d.view(), drop.group, d.core.clock.timeZone) : undefined;
  if (!s || !task || !into) return [];
  const parent = drop.parentId === null ? null : (d.state.rows.get(drop.parentId) ?? null);
  const after = groupValueAfter(into, task, parent) ?? null;
  if (after === (groupValueNow(into, task) ?? null)) return [];
  return [{ text: groupDropText(into, after as string | null, toastWordsFor(d.core.clock, s)) }]; // an option id or a day, or none
}

function dragHint(d: DragDeps, over: DragState['over']) {
  const key = (id: string) => d.keyOf(id) ?? '';
  const cancels = cancelHint(d);
  if (over?.kind !== 'list') {
    // [UI-19] ADR 191: the phone's views are a screen of their own, so no view takes a drop there
    if (d.state.phone) return [{ text: 'Drop on the list to move the task' }, ...cancels];
    return [
      { text: 'Drop on a view to make the task match it' },
      { text: 'faded views can’t infer a value' },
      ...cancels,
    ];
  }
  if (over.drop.heading)
    return [
      { text: 'Move into' },
      { text: over.drop.heading.title, strong: true, joined: true },
      { text: headingDropWords(d) },
      ...cancels,
    ]; // [TREE-06] ADR 212
  const parentTitle = over.drop.parentId ? (d.schema()?.filter.tasks?.titleOf(over.drop.parentId) ?? '') : null;
  return [
    { text: over.drop.parentId ? 'Nest under' : 'Move to the top level' },
    ...(parentTitle ? [{ text: quotedTitle(parentTitle), strong: true, joined: true }] : []), // [CMD-30] R-362: quoted and cut, as every text names a task
    ...valueHint(d, over.drop), // ADR 229 decision 3: what the toast will say of the value
    {
      text:
        over.drop.siblings === 'sorted'
          ? 'this view is sorted, so only the parent changes'
          : over.drop.siblings === 'by time'
            ? 'a task at a set time is placed by its time, so only the parent changes'
            : 'move left or right to change depth',
    }, // [TREE-06] [VIEW-20]
    ...(d.keyGlyphs()
      ? // arch-exception(command-id-list): the commands whose keys the hint shows ([UI-19]), not behaviour keyed by id
        [{ text: `keyboard: ${['task.indent', 'task.outdent', 'task.moveUp', 'task.moveDown'].map(key).join(' ')}` }]
      : []),
    ...cancels,
  ];
}

/** The ghost that follows the pointer: the first dragged task's title and chips, and how many are dragged. */
function ghost(d: DragDeps, drag: DragState) {
  const data = d.rowData().get(drag.ids[0] ?? '');
  return {
    title: data?.title ?? '…',
    chips: data?.chips ?? [],
    count: drag.ids.length,
    x: drag.x + GHOST_OFFSET.x,
    y: drag.y + GHOST_OFFSET.y,
  };
}

/**
 * The sidebar's marks and the callout over a view. Until the decision no view can say whether it takes the tasks:
 * no marks and no callout, rather than every view faded.
 */
function viewMarks(drag: DragState, onView: { viewId: string; x: number; y: number } | null) {
  if (!drag.decided) return { callout: null, sidebar: undefined };
  return {
    callout: onView ? { text: drag.targets[onView.viewId]?.text ?? '', x: onView.x, y: onView.y } : null,
    sidebar: {
      targets: Object.fromEntries(Object.entries(drag.targets).map(([k, v]) => [k, v.ok])),
      overId: onView?.viewId ?? null,
    },
  };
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
    hint: dragHint(d, over),
    list: { rows: drag.rows, line: onList?.line ?? null, newParentId: onList?.parentId ?? null },
    ...viewMarks(drag, onView),
  };
}

/** The surface's drag controls (`App.vue`'s pointer handlers), over one drag's state. */
export function dragControls(d: DragDeps) {
  return {
    startDrag: (id: string, x: number, y: number) => startDrag(d, id, x, y),
    dragOver: (x: number, y: number, target: DragPoint) => dragOver(d, x, y, target),
    endDrag: () => endDrag(d),
    cancelDrag: () => cancelDrag(d),
  };
}
