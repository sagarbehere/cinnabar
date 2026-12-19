// The store's list layers (ADR 159): the list, the Trash and the sidebar; tasks that stop matching, the selection and
// the side pane; then the commands, whose reach above them is connected once the store is built.
import { maintenance, type CommandId } from '@cinnabar/core';
import { computed } from 'vue';
import { trackChanges } from './changes';
import { sidebarJumps } from './state/chrome';
import { createCommands } from './state/commands';
import { createFolding } from './state/folding';
import { createLingering } from './state/linger';
import { createLoading } from './state/loading';
import { createPanes } from './state/panes';
import { createScreens } from './state/screens';
import { createSelection } from './state/selection';
import { diagnosticsReader, guardNoter } from './state/wakes';
import type { StoreFoundation } from './store-foundation';
import type { AppOptions } from './store-options';

/** The list, the Trash, the sidebar (`state/loading.ts`, `state/screens.ts`, `state/chrome.ts`). */
export function listSection(o: AppOptions, f: StoreFoundation) {
  const { state, core, schema, view, queue } = f;
  const loading = createLoading({
    state,
    core,
    schema,
    view,
    clock: o.clock,
    localState: o.localState,
    timed: queue.timed,
    afterPaint: o.afterPaint,
    guard: {
      watches: o.clickGuardWatches,
      noted: guardNoter(o.log),
      life: o.life,
    }, // [CMD-33] ADR 242's amendment, decision 4
  });
  const tagNames = computed(() => state.tags.map((u) => u.tag));
  const screens = createScreens({
    state,
    core,
    post: queue.post,
    enqueue: queue.enqueue,
    painted: o.painted,
    onRefresh: loading.onRefresh,
    timeFormat: f.synced.timeFormatOrDefault,
    readDiagnostics: diagnosticsReader(state, o.log),
    diagnostics: o.log !== null,
  });
  // [SYNC-03] ADR 057: the storage's change signal is the one trigger for a refresh (`changes.ts`), subscribed at start.
  const changes = trackChanges({
    post: queue.post,
    refresh: loading.refresh,
    maintenance: async () => f.showRepairs(await maintenance(core)),
    unasked: loading.unasked,
  });
  /** [CMD-45] The views as the sidebar shows them, and a view's ⌘1–9 key; [UI-04] [VIEW-17] the sidebar, the list's header and the notice above it. */
  const jumps = sidebarJumps(state, f.keyOf);
  return { loading, tagNames, screens, changes, jumps };
}

export type ListSection = ReturnType<typeof listSection>;

/**
 * Tasks that stop matching ([UI-17], [UI-42]), the selection, folding ([CMD-55]) and the side pane ([UI-51], [CMD-50]).
 * `offers` reaches the commands, built after this layer, and is only called once they exist.
 */
export function selectionSection(
  o: AppOptions,
  b: { f: StoreFoundation; list: ListSection },
  offers: (id: CommandId) => boolean,
) {
  const { state, core, schema, view, registry, queue } = b.f;
  const { loading } = b.list;
  const lingering = createLingering({
    state,
    core,
    schema,
    view,
    registry,
    shownFilter: loading.shownFilter,
    loadOutline: loading.loadOutline,
    unasked: loading.unasked,
    sidebarViews: b.list.jumps.sidebarViews,
    showToast: (m) => b.f.toasts.show(m),
    post: queue.post,
    textFocused: o.textFocused,
    lingerMs: o.timings?.lingerMs,
    onRefresh: loading.onRefresh,
    undo: b.f.undo,
  });
  const selection = createSelection({
    state,
    core,
    schema,
    onRefresh: loading.onRefresh,
    afterEveryJob: queue.afterEveryJob,
    navigable: loading.navigable,
    post: queue.post,
    enqueue: queue.enqueue,
    localState: o.localState,
    loadOutline: loading.loadOutline,
    loadRows: loading.loadRows,
    stopCountdowns: lingering.stopAll,
    painted: o.painted,
  });
  const folding = createFolding({
    state,
    localState: o.localState,
    listRows: loading.listRows,
    navigable: loading.navigable,
  });
  const panes = createPanes({
    state,
    schema,
    clock: o.clock,
    detailTask: selection.detailTask,
    allSelectedDone: selection.allSelectedDone,
    selectedKind: selection.selectedKind,
    offers,
  });
  return { lingering, selection, folding, panes };
}

export type SelectionSection = ReturnType<typeof selectionSection>;

/** The commands; what they reach above them is connected at the end of the store (ADR 159 decision 2). */
export function commandSection(o: AppOptions, b: { f: StoreFoundation; list: ListSection; sel: SelectionSection }) {
  const { state, core, registry, undo, schema, view, toasts, queue } = b.f;
  const { lingering, selection } = b.sel;
  return createCommands({
    state,
    core,
    registry,
    undo,
    schema,
    view,
    listRows: b.list.loading.listRows,
    enqueue: queue.enqueue,
    settled: queue.settled,
    within: queue.within,
    changes: b.list.changes,
    toasts,
    problemOf: b.f.problems.problemOf,
    download: o.download,
    textFocused: o.textFocused,
    typeAhead: o.typeAhead,
    paneShown: b.sel.panes.paneShown,
    closeScreen: b.list.screens.closeScreen,
    lingering: {
      watch: lingering.watch,
      lingerIfLeft: lingering.lingerIfLeft,
      lingerIfElsewhere: lingering.lingerIfElsewhere,
    },
    openView: selection.openView,
    selectNow: selection.selectNow,
    stopSelecting: selection.stopSelecting,
    loadRows: b.list.loading.loadRows,
    openParent: b.sel.folding.openParent,
    copy: o.account.copy,
    keyOf: b.f.keyOf,
  });
}

export type CommandSection = ReturnType<typeof commandSection>;
