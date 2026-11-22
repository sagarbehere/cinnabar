// [UI-115] [DATA-66] ADR 218 decision 7: where a drop in the sidebar puts a view or a sidebar group, decided from what the
// pointer is over in the sidebar as drawn while dragging (`sidebarOrder` with the item dragged): the move it makes, or
// none when the place takes nothing or would change nothing. The drag's marks and its drop both ask it (P5).
import type { Position } from './ordering';
import { sidebarOrder, type Arranged, type Arrangement, type ViewLayout } from './sidebar-order';

/** What the pointer is over in the sidebar while a view or a group is dragged. */
export interface SidebarSpot {
  /** A view's row, or a section's heading (null: Saved views'). */
  on: { view: string } | { heading: string | null };
  /** In the upper half of what `on` names. */
  upper: boolean;
  /** In the upper half of its section's part of the sidebar: its heading and its views (the built-in views' alone). */
  sectionUpper: boolean;
}

/**
 * A drop's move: a view within its section, a view to another section (`group` null: Saved views; a built-in view's is
 * null too), or a group among the groups.
 */
export type SidebarMove =
  | { kind: 'view'; id: string; group: string | null; position: Position; dir: 'up' | 'down' }
  | { kind: 'viewTo'; id: string; group: string | null; position: Position }
  | { kind: 'group'; id: string; position: Position; dir: 'up' | 'down' };

type Laid = ViewLayout<Arrangement['views'][number]>;

/** A section of the sidebar as drawn: the built-in views, or a group's or Saved views' (`group` null). */
interface Part {
  builtin: boolean;
  group: string | null;
  ids: string[];
}

const partsOf = (laid: Laid): Part[] => [
  { builtin: true, group: null, ids: laid.builtin.map((v) => v.id) },
  ...laid.sections.map((s) => ({ builtin: false, group: s.group, ids: s.views.map((v) => v.id) })),
];

/** Which way `id` would move among `ids` put at `position`, or null when it would stay where it is. */
function shifted(ids: readonly string[], id: string, position: Position): 'up' | 'down' | null {
  if (typeof position === 'object' && ('before' in position ? position.before : position.after) === id) return null; // beside itself
  const rest = ids.filter((x) => x !== id);
  const to =
    position === 'first'
      ? 0
      : position === 'last'
        ? rest.length
        : 'before' in position
          ? rest.indexOf(position.before)
          : rest.indexOf(position.after) + 1;
  const at = ids.indexOf(id);
  if (to < 0 || to === at) return null; // a neighbour not shown, or where it is
  return to < at ? 'up' : 'down';
}

function viewDrop(laid: Laid, id: string, spot: SidebarSpot): SidebarMove | null {
  const parts = partsOf(laid);
  const from = parts.find((p) => p.ids.includes(id));
  if (!from) return null; // not in the sidebar
  const { on } = spot;
  const to =
    'view' in on ? parts.find((p) => p.ids.includes(on.view)) : parts.find((p) => !p.builtin && p.group === on.heading);
  if (!to || to.builtin !== from.builtin) return null; // a built-in view stays with the built-in views, yours with yours
  const position: Position = 'view' in on ? (spot.upper ? { before: on.view } : { after: on.view }) : 'last';
  if (to !== from) return { kind: 'viewTo', id, group: to.group, position };
  const dir = shifted(from.ids, id, position);
  return dir ? { kind: 'view', id, group: from.group, position, dir } : null;
}

function groupDrop(laid: Laid, id: string, spot: SidebarSpot): SidebarMove | null {
  const parts = partsOf(laid);
  const groups = parts.flatMap((p) => (p.builtin || p.group === null ? [] : [p.group]));
  if (!groups.includes(id)) return null; // not shown
  const { on } = spot;
  const part =
    'view' in on ? parts.find((p) => p.ids.includes(on.view)) : parts.find((p) => !p.builtin && p.group === on.heading);
  if (!part) return null;
  const position: Position = part.builtin
    ? 'first'
    : part.group === null
      ? 'last'
      : spot.sectionUpper
        ? { before: part.group }
        : { after: part.group };
  const dir = shifted(groups, id, position);
  return dir ? { kind: 'group', id, position, dir } : null;
}

/** [UI-115] The move a drop of `item` on `spot` makes in the sidebar laid out from `a`'s views and groups, or null. */
export function sidebarDrop(
  a: Pick<Arrangement, 'views' | 'groups'>,
  item: Arranged,
  spot: SidebarSpot,
): SidebarMove | null {
  const laid = sidebarOrder(a.views, a.groups, item);
  return 'view' in item ? viewDrop(laid, item.view, spot) : groupDrop(laid, item.group, spot);
}
