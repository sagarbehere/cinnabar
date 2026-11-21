// The order views are shown in (R-12, ADR 068 decision 1): built-in views, then each sidebar group in
// its order with its views in theirs, then "Saved views". The sidebar, ⌘1–9 ([CMD-45]), their tooltips,
// the palette, where a task went ([UI-42]) and Settings → Views ([UI-58]) all read it from here.
import { compareOrder } from './ordering';
import type { SidebarGroupRow, View } from './views';

/** The section of views in no sidebar group, or in a group that is gone. */
export const SAVED_VIEWS = 'Saved views';

type Placed = Pick<View, 'id' | 'order_key' | 'is_builtin' | 'sidebar_group_id' | 'pinned'>;
type Group = Pick<SidebarGroupRow, 'id' | 'name' | 'order_key'>;

/** A heading and its views; `group` is null for Saved views. */
export interface ViewSection<V> {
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
export function viewSections<V extends Placed>(views: readonly V[], groups: readonly Group[]): ViewLayout<V> {
  const sorted = [...views].sort(compareOrder);
  const builtin = sorted.filter((v) => v.is_builtin);
  const yours = sorted.filter((v) => !v.is_builtin);
  const known = new Set(groups.map((g) => g.id));
  const sections: ViewSection<V>[] = [...groups]
    .sort(compareOrder)
    .map((g) => ({ group: g.id, name: g.name, views: yours.filter((v) => v.sidebar_group_id === g.id) }));
  sections.push({
    group: null,
    name: SAVED_VIEWS,
    views: yours.filter((v) => v.sidebar_group_id === null || !known.has(v.sidebar_group_id)),
  });
  const shown = sections.filter((s) => s.views.length > 0);
  return { builtin, sections: shown, inOrder: [...builtin, ...shown.flatMap((s) => s.views)] };
}

/** [CMD-45] The sidebar: the pinned views, laid out as it shows them ([VIEW-16]). */
export function sidebarOrder<V extends Placed>(views: readonly V[], groups: readonly Group[]): ViewLayout<V> {
  return viewSections(
    views.filter((v) => v.pinned),
    groups,
  );
}

/** [CMD-45] A view's ⌘ number in the sidebar (1–9), or none: past the ninth, or not in the sidebar. */
export function jumpNumber(sidebar: ViewLayout<Pick<View, 'id'>>, id: string): number | undefined {
  const n = sidebar.inOrder.findIndex((v) => v.id === id) + 1;
  return n >= 1 && n <= 9 ? n : undefined;
}

/**
 * [UI-58] Where a view sits, for Settings → Views: "in the “Home” group · ⌘8", "in Saved views";
 * a built-in view only by its key ("⌘3"), or nothing. `key` is the view's ⌘ number as shown.
 */
export function viewPlaceText(
  place: 'builtin' | Pick<ViewSection<unknown>, 'group' | 'name'>,
  key: string | undefined,
): string | undefined {
  if (place === 'builtin') return key;
  const where = place.group === null ? `in ${place.name}` : `in the “${place.name}” group`;
  return key ? `${where} · ${key}` : where;
}
