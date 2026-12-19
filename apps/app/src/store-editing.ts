// The store's layers that run commands (ADR 159): the tag list, the row editor, the entry row, the sidebar's chrome,
// the menus, the view editor, the phone's stack, the quick filter, the pickers, dragging and the controls.
import { listCursor, windowTimers } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { controlRunner } from './controls';
import { dragView as drawDrag, type DragDeps } from './drag';
import { sidebarDragControls } from './sidebar-drag';
import type { AppState } from './state/app-state';
import { createChrome } from './state/chrome';
import { createEditor } from './state/editor';
import { createEntry } from './state/entry';
import { createMenus } from './state/menus';
import { createPhoneStack } from './state/phone-stack';
import { createPickedTask } from './state/picked-task';
import { createPickers } from './state/pickers';
import { createQuickFilter } from './state/quick-filter';
import { createRowEditor } from './state/row-editor';
import { tagList } from './state/tag-list';
import type { StoreFoundation } from './store-foundation';
import type { CommandSection, ListSection, SelectionSection } from './store-list';
import type { AppOptions } from './store-options';
import { onGroup, onTrashRow, viewTarget, type Target } from './target';

type Below = { f: StoreFoundation; list: ListSection; sel: SelectionSection; cmd: CommandSection };

/** The tag list, the row editor and the entry row. */
export function entrySection(b: Below) {
  const { state, core, schema, view, synced, queue } = b.f;
  const { loading } = b.list;
  const { run, runThen, runNow, on } = b.cmd;
  /** [UI-65] The one tag list (R-11), and Settings → Tags. */
  const tags = tagList({ core, state, post: queue.post, run, runThen, listCursor, onRefresh: loading.onRefresh });
  /** [UI-69] The row editor (`state/row-editor.ts`). */
  const rowEditor = createRowEditor({ state, schema, loadTags: tags.load, timeZone: () => core.clock.timeZone });
  // [CMD-27] [UI-52] (`state/entry.ts`)
  const entry = createEntry({
    state,
    core,
    listRows: loading.listRows,
    view,
    schema,
    tagNames: b.list.tagNames,
    weekStart: synced.weekStartNow,
    workdays: synced.workdays,
    timeFormat: synced.timeFormat,
    keyFor: b.sel.selection.keyFor,
    openParentIn: b.sel.folding.openParentIn,
    unfoldGroup: b.sel.folding.unfoldGroup,
    enqueue: queue.enqueue,
    runNow,
    on,
    loadTags: tags.load,
    post: queue.post,
    selectNow: b.sel.selection.selectNow,
    timers: windowTimers,
    loadOutline: loading.loadOutline,
  });
  return { tags, rowEditor, entry };
}

export type EntrySection = ReturnType<typeof entrySection>;

/** The sidebar's chrome, the menus, the view editor and the phone's stack. */
export function menuSection(o: AppOptions, b: Below & { edit: EntrySection }) {
  const { state, core, schema, view, titleOf, keyOf, queue } = b.f;
  const { screens, jumps } = b.list;
  const { selection, panes } = b.sel;
  const { viewCommands, commandsOn, now, run } = b.cmd;
  const chrome = createChrome({
    state,
    core,
    schema,
    view,
    sidebarViews: jumps.sidebarViews,
    jumpKey: jumps.jumpKey,
    viewCommands,
  }); // [UI-04] [VIEW-17]
  /** [UI-50] [UI-57] [UI-63] The right-click menus (`state/menus.ts`); the sidebar's acts on the open view, nothing selected, or on the phone the view pressed (D77). */
  const menus = createMenus({
    state,
    titleOf,
    keyOf,
    viewCommands,
    commandsOn,
    now,
    run,
    allSelectedDone: () => selection.allSelectedDone.value,
    selectedKind: () => selection.selectedKind.value,
  });
  // [UI-20] [UI-21] [UI-67] (`state/editor.ts`)
  const editor = createEditor({
    state,
    core,
    schema,
    enqueue: queue.enqueue,
    runThenNow: b.cmd.runThenNow,
    closeScreen: screens.closeScreen,
    showScreen: screens.showScreen,
    toList: screens.toList,
    openView: selection.openView,
    showProblem: b.f.problems.showProblem,
    onRefresh: b.list.loading.onRefresh,
    loadTags: b.edit.tags.load,
  });
  // [UI-83] [UI-87] ADR 172
  const phone = createPhoneStack({
    state,
    toList: screens.toList,
    arrangement: o.arrangement,
    pointer: o.pointer,
    keyboard: o.keyboard,
    paneShown: panes.paneShown,
    back: {
      host: o.history,
      post: queue.post,
      closeScreen: screens.closeScreen,
      afterClose: screens.afterClose,
      leaveEditor: editor.leaveEditor,
      taskShown: () => panes.pane.value?.kind === 'detail',
    },
  });
  return { chrome, menus, editor, phone };
}

export type MenuSection = ReturnType<typeof menuSection>;

/** The quick filter ([UI-59], [UI-66], ADR 030) and the pickers (`state/pickers.ts`). */
export function pickerSection(o: AppOptions, b: Below & { edit: EntrySection; menu: MenuSection }) {
  const { state, core, schema, registry, synced, titleOf, keyOf, queue } = b.f;
  const { loading, screens } = b.list;
  const { selection, folding } = b.sel;
  const { editor } = b.menu;
  const picked = createPickedTask({
    state,
    core,
    loadRows: loading.loadRows,
    openView: selection.openView,
    openTaskNow: selection.openTaskNow,
    openParent: folding.openParent,
    jumpList: selection.jumpList,
  });
  const quick = createQuickFilter({
    state,
    core,
    schema,
    enqueue: queue.enqueue,
    loadOutline: loading.loadOutline,
    toList: screens.toList,
    openView: selection.openView,
  });
  const pickers = createPickers({
    state,
    core,
    schema,
    weekStart: synced.weekStartNow,
    workdays: synced.workdays,
    tagNames: b.list.tagNames,
    registry,
    context: b.cmd.context,
    titleOf,
    keyOf,
    jumpKey: b.list.jumps.jumpKey,
    themePreference: () => o.theme.value,
    loadTags: b.edit.tags.load,
    oneTask: selection.oneTask,
    enqueue: queue.enqueue,
    run: b.cmd.run,
    pickCopying: b.cmd.pickCopying,
    runNow: b.cmd.runNow,
    runNowCreated: b.cmd.runNowCreated,
    leaveEditor: editor.leaveEditor,
    openFromOutside: editor.openFromOutside,
    openView: selection.openView,
    openPicked: picked.openPicked,
    onRefresh: loading.onRefresh,
  });
  return { quick, pickers, picked };
}

export type PickerSection = ReturnType<typeof pickerSection>;

/** Dragging ([UI-18], [UI-19]; `drag.ts`) and the controls' clicks. */
export function dragSection(o: AppOptions, b: Below) {
  const { state, core, keyOf, schema, view, queue } = b.f;
  const { loading } = b.list;
  const { selection } = b.sel;
  const drag: DragDeps = {
    state,
    core,
    keyOf,
    keyGlyphs: o.keyGlyphs,
    schema: () => schema.value,
    view: () => view.value,
    listRows: () => loading.listRows.value,
    navigable: () => loading.navigable.value,
    held: () => loading.heldIds.value,
    rowData: () => loading.rowData.value,
    post: queue.post,
    enqueue: queue.enqueue,
    selectNow: selection.selectNow,
    runNow: b.cmd.runNow,
    on: b.cmd.on,
    loadRows: loading.loadRows,
    unfoldGroup: b.sel.folding.unfoldGroup,
  };
  const dragView = computed(() => drawDrag(drag));
  const sidebar = sidebarDragControls({ state, keyOf, keyGlyphs: o.keyGlyphs, run: b.cmd.run }); // [UI-115]
  const sidebarDragView = computed(sidebar.sidebarDragView);
  const runControl = controlsFor(state, {
    run: b.cmd.run,
    ignored: loading.ignored,
    select: selection.select,
    on: b.cmd.on,
    trashSelect: b.list.screens.trashActions.select,
    now: b.cmd.now,
  });
  return { drag, dragView, sidebar, sidebarDragView, runControl };
}

export type DragSection = ReturnType<typeof dragSection>;

type ControlOptions = Parameters<typeof controlRunner<Target>>[0];

/** [UI-61] A control's click (ADR 101): its command, on its row (a list row, or the Trash's), its view (ADR 104) or its tasks (ADR 164) when it names one. */
function controlsFor(
  state: AppState,
  d: Pick<ControlOptions, 'run' | 'ignored'> & {
    select: (row: string, how: 'replace') => unknown;
    on: ControlOptions['list']['target'];
    trashSelect: ControlOptions['trash']['select'];
    now: () => Target;
  },
) {
  return controlRunner<Target>({
    run: d.run,
    inTrash: () => state.screen === 'trash',
    ignored: d.ignored,
    list: { select: (row) => d.select(row, 'replace'), target: d.on }, // a row's tasks, or a control's (ADR 164)
    trash: { select: d.trashSelect, target: (row) => onTrashRow(d.now(), row) },
    view: (id) => viewTarget(state.views, id, 'settings'), // [UI-58] ADR 104
    group: (id) => onGroup(state.groups, id, 'settings'), // [UI-58] [CMD-62]
  });
}
