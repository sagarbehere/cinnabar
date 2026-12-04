// The sidebar, the list's header and the notice above it (ADR 112): what each shows of the views,
// their counts and keys ([UI-04], [CMD-45], [VIEW-15], [VIEW-17], [PROP-12]).
import {
  branchNoticeText,
  goneGroupingText,
  listNeedsRepair,
  badgeNumber,
  countByDefault,
  countChoice,
  offeredOf,
  offersNewTask,
  touchFirst,
  branchStatusText,
  builtinViewId,
  groupByWords,
  groupingOf,
  jumpNumber,
  jumpRangeText,
  needsRepairText,
  sidebarOrder,
  HEADER_SEPARATOR,
  shownCountText,
  viewCountParts,
  viewNeedsRepair,
  viewBranch,
  viewProblems,
  type CommandId,
  type CoreContext,
  type Schema,
  type View,
  type ViewLayout,
} from '@cinnabar/core';
import { filterText, formatHeaderDate, viewIcon, type IconName } from '@cinnabar/ui/logic';
import type { SchemaContext } from '@cinnabar/filter';
import { computed, type ComputedRef, type ShallowRef } from 'vue';
import { BUILTIN_STYLE } from '../view-style';
import type { AppState } from './app-state';

export interface ChromeDeps {
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  /** [CMD-45] The views as the sidebar shows them, top to bottom. */
  sidebarViews: ComputedRef<ViewLayout<View>>;
  /** [UI-61] [CMD-45] A view's ⌘1–9 key. */
  jumpKey: (id: string) => string | undefined;
  /** R-134: the view commands available for the open view, as the registry says (the sidebar menu's too). */
  viewCommands: () => readonly CommandId[];
}

/** The screens the sidebar's footer opens, its icon lit while one is open ([UI-60], [UI-62], [UI-64]). */
const FOOTER_SCREENS = ['help', 'trash', 'settings'] as const;

/** [CMD-45] [VIEW-16] The sidebar: the pinned views, built-ins first, each with its count, key and repair note. */
function sidebarOf(d: ChromeDeps, builtinKey: (id: string) => string | undefined) {
  const { state } = d;
  return computed(() => {
    const s = d.schema.value;
    const repairNote = (v: View) => (s ? viewProblems(s, v)[0] : undefined); // [PROP-12] why it needs repair, if it does
    const { builtin, sections } = d.sidebarViews.value; // [CMD-45] [VIEW-16] pinned views, built-ins included
    /** [VIEW-21] ADR 248: its one number in the sidebar, as its choice says (its own, else core's default for it); none for a view that needs repair ([PROP-18]). */
    const countOf = (v: View) =>
      s && viewNeedsRepair(s, v)
        ? undefined
        : badgeNumber(countChoice(v.layout_opts, countByDefault(d.core, v)), state.counts[v.id]);
    const builtinEntry = (v: View) => {
      const style = BUILTIN_STYLE[builtinKey(v.id) ?? ''];
      return {
        id: v.id,
        name: v.name,
        icon: viewIcon(v.icon),
        tone: style?.tone,
        filled: style?.filled,
        count: countOf(v),
        keys: d.jumpKey(v.id),
        repairNote: repairNote(v),
      };
    };
    const entry = (v: View) => {
      const b = s ? viewBranch(s, v) : null; // [VIEW-17]
      return {
        id: v.id,
        name: v.name,
        icon: viewIcon(v.icon),
        count: countOf(v),
        repairNote: repairNote(v),
        ...(b?.state === 'done' || b?.state === 'trash'
          ? { finished: { state: b.state, text: branchStatusText({ state: b.state, title: b.title }) } }
          : {}),
        keys: d.jumpKey(v.id),
      };
    };
    return {
      builtin: builtin.map(builtinEntry),
      groups: sections.map((x) => ({ id: x.group, name: x.name, views: x.views.map(entry) })), // null: Saved views, no group
      // The open view is marked unless the Trash or Help is in the list's place (R-69: worked out here, not in App.vue).
      activeId: state.screen === 'trash' || state.screen === 'help' ? null : state.viewId,
      screen: FOOTER_SCREENS.find((x) => x === state.screen) ?? null,
    };
  });
}

/** [CMD-45] The views as the sidebar shows them, top to bottom (⌘1–9 count them), and [UI-61] a view's ⌘1–9 key, as its tooltip, the palette and Settings show it. */
export function sidebarJumps(
  state: Pick<AppState, 'views' | 'groups' | 'sidebarDrag'>,
  keyOf: (id: string) => string | undefined,
) {
  // [UI-115] while one of your views is dragged, empty groups' headings and Saved views' show too (no view, so no number moves)
  const sidebarViews = computed(() => sidebarOrder(state.views, state.groups, state.sidebarDrag?.item));
  const jumpKey = (id: string) => {
    const n = jumpNumber(sidebarViews.value, id);
    return n ? keyOf(`view.jump.${n}`) : undefined;
  };
  /** [UI-58] A sidebar group's ⌘ numbers, from its views': "⌘5–7". */
  const jumpRange = (ids: readonly string[]) =>
    jumpRangeText(
      ids.map((id) => jumpNumber(sidebarViews.value, id)),
      (n) => keyOf(`view.jump.${n}`),
    );
  return { sidebarViews, jumpKey, jumpRange };
}

export function createChrome(d: ChromeDeps) {
  const { state } = d;
  const builtinKeyOf = new Map(Object.keys(BUILTIN_STYLE).map((k) => [builtinViewId(d.core, k), k]));
  const builtinKey = (id: string) => builtinKeyOf.get(id);

  /**
   * [VIEW-17] The notice above the list when the open view's task is done, in the Trash or gone; else, [VIEW-18] ADR 212
   * decision 17, when its grouping alone is gone and its tasks are listed ungrouped.
   */
  const viewNotice = computed(() => {
    const s = d.schema.value;
    const v = d.view.value;
    if (!s || !v || state.screen !== 'list') return null;
    const b = viewBranch(s, v);
    if (!b || b.state === 'open') return groupingNotice(s, v); // a followed task's notice first: its actions matter more

    const message = branchNoticeText({ state: b.state, title: b.title });
    // R-134: which actions the notice offers, in its order ([VIEW-17]: a task gone forever leaves only Delete), as far as the
    // registry offers them now (Restore while the task is in the Trash, Unpin while the view is pinned): no command's rule again.
    const ids = offeredOf(
      d.viewCommands(),
      b.state === 'gone' ? ['view.delete'] : ['view.restoreTask', 'view.unpin', 'view.delete'],
    );
    const icon: IconName = b.state === 'done' ? 'check' : b.state === 'trash' ? 'trash' : 'blocked';
    return { message, icon, actions: ids }; // each a CommandButton, labelled by its command's title
  });

  /** [VIEW-18] ADR 212 decision 17: the notice over a list shown ungrouped as its grouping alone is gone, with *Group by…*. */
  function groupingNotice(s: Schema, v: View) {
    const gone = listNeedsRepair(s, v) ? undefined : goneGroupingText(v, s);
    const icon: IconName = 'layers';
    return gone ? { message: gone, icon, actions: offeredOf(d.viewCommands(), ['view.groupBy']) } : null;
  }

  /**
   * [UI-04] ADR 248: the view's count in parts the line joins ("1 task", "8 in Someday"), or "3 of 9 shown" while the
   * quick filter narrows it ([UI-59]). A view whose list can't be read has no count: its list's, which is empty ([PROP-18]).
   */
  const countParts = computed((): string[] => {
    const total = state.counts[state.viewId];
    return total === undefined
      ? viewCountParts({ rest: state.count, someday: 0 })
      : state.quick?.applied
        ? [shownCountText(state.count, total)]
        : viewCountParts(total);
  });
  /** [UI-59] The same count on one line: the quick filter's bar. */
  const countText = computed(() => countParts.value.join(HEADER_SEPARATOR));

  /**
   * [UI-96] ADR 187: which control offers *New task* in this view: the header's with a mouse, the floating + on the phone or
   * under a finger, but not in the selection mode (its bar takes that room); none in a view that offers none (R-329).
   */
  const newTaskControl = (viewId: string): 'header' | 'floating' | null =>
    !offersNewTask(d.core, viewId) ? null : !touchFirst(state) ? 'header' : state.selecting ? null : 'floating';

  /** [UI-04] The pill: the filter, or why the view needs repair; and the grouping, its own button (ADR 212's amendment, point 11). */
  const pillParts = (problem: string | undefined, v: View, schema: SchemaContext) =>
    problem === undefined
      ? { summary: filterText(v.filter, schema), grouping: groupByWords(groupingOf(v, schema), schema) ?? undefined }
      : { summary: needsRepairText(problem), grouping: undefined };
  const header = computed(() => {
    const v = d.view.value;
    const s = d.schema.value;
    if (!v || !s) return null;
    const style = v.is_builtin ? BUILTIN_STYLE[builtinKey(v.id) ?? ''] : undefined;
    // [UI-04] The date, then the count in parts (`countParts`: `viewCountParts` of the view's `ViewCount`, ADR 248), joined with " · ".
    const [date, count] = [formatHeaderDate(state.today), countParts.value];
    const problem = viewProblems(s, v)[0];
    // [UI-24] ADR 193: the phone, which shows no pill, says a view needs repair in the date line's place (`problem`)
    return {
      title: v.name,
      icon: viewIcon(v.icon),
      tone: style?.tone,
      filled: style?.filled,
      date,
      count,
      ...pillParts(problem, v, s.filter),
      problem: problem === undefined ? undefined : needsRepairText(problem),
      newTask: newTaskControl(v.id),
    };
  });

  return { sidebar: sidebarOf(d, builtinKey), viewNotice, countText, header };
}
