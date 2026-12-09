// The order views are shown in (R-12, ADR 068 decision 1): built-in views, then each sidebar group in
// its order with its views in theirs, then "Saved views". The sidebar, ⌘1–9 ([CMD-45]), their tooltips,
// the palette, where a task went ([UI-42]) and Settings → Views ([UI-58]) all read it from here.
import { compareOrder, type Position } from './ordering';
import type { SidebarGroupRow, View } from './views';
import { oneLineName } from './one-line';

/** The section of views in no sidebar group, or in a group that is gone. */
export const SAVED_VIEWS = 'Saved views';

type Placed = Pick<View, 'id' | 'order_key' | 'is_builtin' | 'sidebar_group_id' | 'pinned'>;
type Group = Pick<SidebarGroupRow, 'id' | 'name' | 'order_key'>;

/** A heading and its views; `group` is null for Saved views. */
interface ViewSection<V> {
  group: string | null;
  name: string;
  views: V[];
}

/** Views as the sidebar lays them out: the built-in ones, the sections, and all of them top to bottom. */
export interface ViewLayout<V> {
  builtin: V[];
  sections: ViewSection<V>[];
  inOrder: V[];
}

/**
 * `views` laid out in the sidebar's order, whichever views they are (Settings → Views lays out all of
 * them, pinned or not). A section with none of `views` is left out; Saved views comes last.
 */
export function viewSections<V extends Placed>(
  views: readonly V[],
  groups: readonly Group[],
  o: { emptyGroups?: boolean; emptySaved?: boolean } = {},
): ViewLayout<V> {
  const sorted = [...views].sort(compareOrder);
  const builtin = sorted.filter((v) => v.is_builtin);
  const known = new Set(groups.map((g) => g.id));
  const inGroup = (group: string | null) => sorted.filter((v) => !v.is_builtin && shownGroup(v, known) === group);
  const sections: ViewSection<V>[] = [...groups]
    .sort(compareOrder)
    .map((g) => ({ group: g.id, name: g.name, views: inGroup(g.id) }));
  sections.push({ group: null, name: SAVED_VIEWS, views: inGroup(null) });
  const shown = sections.filter(
    (s) => s.views.length > 0 || (s.group === null ? o.emptySaved === true : o.emptyGroups === true),
  );
  return { builtin, sections: shown, inOrder: [...builtin, ...shown.flatMap((s) => s.views)] };
}

/** [DATA-66] The group a view of yours is shown in: its group while that is live (in `known`), else null, "Saved views". */
const shownGroup = (v: Pick<View, 'sidebar_group_id'>, known: ReadonlySet<string>): string | null =>
  v.sidebar_group_id !== null && known.has(v.sidebar_group_id) ? v.sidebar_group_id : null;

/** [DATA-66] Your views shown in `group` (null: "Saved views"), in drawn order: where a view moved to that group goes among. */
export function groupViews<V extends Placed>(views: readonly V[], groups: readonly Group[], group: string | null): V[] {
  const known = new Set(groups.map((g) => g.id));
  return views.filter((v) => !v.is_builtin && shownGroup(v, known) === group).sort(compareOrder);
}

/** [DATA-66] The views of `view`'s section, itself included, in drawn order: the built-in views, or those of its group. */
export const sectionViews = <V extends Placed>(views: readonly V[], groups: readonly Group[], view: Placed): V[] =>
  view.is_builtin
    ? views.filter((v) => v.is_builtin).sort(compareOrder)
    : groupViews(views, groups, shownGroup(view, new Set(groups.map((g) => g.id))));

/**
 * [DATA-66] Why `view` can't be put in `group` (null: "Saved views") among the live `groups`, or null: a built-in view is in
 * no group, and a group deleted or unknown takes nothing. What sync or an import stores anyway reads as [DATA-66] says.
 */
export function viewGroupProblem(
  view: Pick<View, 'is_builtin'>,
  group: string | null,
  groups: readonly Pick<Group, 'id'>[],
): string | null {
  if (view.is_builtin) return 'A built-in view stays with the built-in views.';
  return group === null || groups.some((g) => g.id === group) ? null : 'That sidebar group doesn’t exist.';
}

/**
 * [CMD-45] The sidebar: the pinned views, laid out as it shows them ([VIEW-16]). [UI-115] While one of your views is
 * `dragged`, every group's heading shows, and Saved views', each taking a drop.
 */
export function sidebarOrder<V extends Placed>(
  views: readonly V[],
  groups: readonly Group[],
  dragged?: Arranged,
): ViewLayout<V> {
  const yours = dragged !== undefined && 'view' in dragged && views.some((v) => v.id === dragged.view && !v.is_builtin);
  return viewSections(
    views.filter((v) => v.pinned),
    groups,
    yours ? { emptyGroups: true, emptySaved: true } : {},
  );
}

/** [UI-58] ADR 218 decision 13: Settings → Views' layout: every view, and every group, an empty one too (the sidebar hides those). */
export const settingsLayout = <V extends Placed>(views: readonly V[], groups: readonly Group[]): ViewLayout<V> =>
  viewSections(views, groups, { emptyGroups: true });

/** [CMD-62] The list the person arranges in: the sidebar, or Settings → Views; its views and groups as loaded. */
export interface Arrangement {
  in: 'sidebar' | 'settings';
  views: readonly Placed[];
  groups: readonly Group[];
}

/** What is moved: a view, or a sidebar group. */
export type Arranged = { view: string } | { group: string };

/**
 * [CMD-62] [DATA-66] Where *Move … up* or *down* puts `item` in the list the person sees: before the one above it, or after
 * the one below, within its section (a group among the groups shown); null at an end, or when the list doesn't show it.
 */
export function movePlace(a: Arrangement, item: Arranged, dir: 'up' | 'down'): Position | null {
  const laid = a.in === 'sidebar' ? sidebarOrder(a.views, a.groups) : settingsLayout(a.views, a.groups);
  const among: readonly { id: string }[] =
    'group' in item
      ? laid.sections.filter((s) => s.group !== null).map((s) => ({ id: s.group as string }))
      : ([laid.builtin, ...laid.sections.map((s) => s.views)].find((list) => list.some((v) => v.id === item.view)) ??
        []);
  const id = 'group' in item ? item.group : item.view;
  const at = among.findIndex((x) => x.id === id);
  const next = at === -1 ? undefined : among[dir === 'up' ? at - 1 : at + 1];
  if (!next) return null;
  return dir === 'up' ? { before: next.id } : { after: next.id };
}

/**
 * [CMD-62] ADR 218 decision 9: the sidebar group a command acts on, as loaded: the one its target names (a heading's menu,
 * Settings → Views' selection), else its view's (`viewGroupOf`); none once gone, nor for a built-in view or one in Saved views.
 */
export function commandGroup<G extends Group>(
  target: { group: string | undefined; view: Placed | undefined },
  groups: readonly G[],
): G | undefined {
  const id = target.group ?? (target.view ? viewGroupOf(target.view, groups) : null);
  return groups.find((g) => g.id === id);
}

/** [CMD-62] The group a view is shown in, as the palette's group commands take it: none for a built-in view or one in Saved views. */
export const viewGroupOf = (view: Placed, groups: readonly Group[]): string | null =>
  view.is_builtin ? null : shownGroup(view, new Set(groups.map((g) => g.id)));

/** [CMD-62] Whether a name typed for a group renames it: not when it is the name it has, once stored on one line ([DATA-68]). */
export const renamesGroup = (typed: string, name: string): boolean => oneLineName(typed) !== name;

/** [CMD-45] A view's ⌘ number in the sidebar (1–9), or none: past the ninth, or not in the sidebar. */
export function jumpNumber(sidebar: ViewLayout<Pick<View, 'id'>>, id: string): number | undefined {
  const n = sidebar.inOrder.findIndex((v) => v.id === id) + 1;
  return n >= 1 && n <= 9 ? n : undefined;
}

/**
 * [UI-58] A sidebar group's ⌘ numbers in Settings → Views, from its views' numbers in order (`jumpNumber`): "⌘5–7", "⌘5" for
 * one, none when none has one; `key` shows a number as its key does (the one formatter).
 */
export function jumpRangeText(
  numbers: readonly (number | undefined)[],
  key: (n: number) => string | undefined,
): string | undefined {
  const shown = numbers.filter((n): n is number => n !== undefined);
  const [first, last] = [shown[0], shown.at(-1)];
  if (first === undefined || last === undefined) return undefined;
  const k = key(first);
  return k !== undefined && last !== first ? `${k}–${last}` : k;
}
