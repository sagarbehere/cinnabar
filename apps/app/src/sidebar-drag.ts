// [UI-115] ADR 218 decision 7: a view or a sidebar group dragged in the sidebar, on a computer. Where its drop goes is core's
// (`sidebarDrop`, which the drop's command asks again at its turn); this holds the drag's state and draws its ghost and hint.
import { DRAG_KEYS, sidebarDrop, type Arranged, type SidebarSpot, type View } from '@cinnabar/core';
import { GHOST_OFFSET, sidebarMark } from '@cinnabar/ui/logic';
import type { AppState, SidebarDragState } from './state/app-state';
import { onGroup, viewTarget, type Target } from './target';

export interface SidebarDragDeps {
  state: Pick<AppState, 'sidebarDrag' | 'views' | 'groups'>;
  /** [UI-61] A key as shown (`keys:…`), nothing while the glyphs are hidden ([UI-86]). */
  keyOf: (id: string) => string | undefined;
  keyGlyphs: () => boolean;
  /** Queues the drop's command on its target (ADR 055). */
  run: (id: 'view.dropInSidebar' | 'group.dropInSidebar', args: { spot: SidebarSpot }, target: Target) => Promise<void>;
}

const nameOf = (d: SidebarDragDeps, item: Arranged): string | undefined =>
  'view' in item
    ? d.state.views.find((v: View) => v.id === item.view)?.name
    : d.state.groups.find((g) => g.id === item.group)?.name;

function start(d: SidebarDragDeps, item: Arranged, x: number, y: number): void {
  const name = nameOf(d, item);
  if (name === undefined) return; // gone meanwhile (another device deleted it)
  d.state.sidebarDrag = { item, name, x, y, over: null, move: null };
}

/** The pointer moved: over a spot of the views (its section's part named), or off them. */
function over(d: SidebarDragDeps, x: number, y: number, at: SidebarDragState['over']): void {
  const drag = d.state.sidebarDrag;
  if (!drag) return;
  const move = at ? sidebarDrop(d.state, drag.item, at.spot) : null;
  Object.assign(drag, { x, y, over: at, move });
}

/** The drop: the move the spot makes, run at its turn by its command, which decides it again from what is loaded then. */
function end(d: SidebarDragDeps): Promise<void> {
  const drag = d.state.sidebarDrag;
  d.state.sidebarDrag = null;
  if (!drag?.move || !drag.over) return Promise.resolve();
  const { item } = drag;
  const args = { spot: drag.over.spot };
  const target =
    'view' in item ? viewTarget(d.state.views, item.view, 'sidebar') : onGroup(d.state.groups, item.group, 'sidebar');
  if (!target) return Promise.resolve(); // gone meanwhile
  return d.run('view' in item ? 'view.dropInSidebar' : 'group.dropInSidebar', args, target);
}

/** What the drag draws: the ghost with its name, the hint, and the sidebar's mark where a drop would land. */
function view(d: SidebarDragDeps) {
  const drag = d.state.sidebarDrag;
  if (!drag) return null;
  // [CMD-07] the declared key, through the one formatter, as a task's drag says it; [UI-86] none after a touch
  const cancels = d.keyGlyphs() ? [{ text: `${d.keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`) ?? ''} cancels` }] : [];
  return {
    ghost: {
      title: drag.name,
      chips: [],
      count: 1,
      bare: true,
      x: drag.x + GHOST_OFFSET.x,
      y: drag.y + GHOST_OFFSET.y,
    },
    hint: [
      { text: 'view' in drag.item ? 'Drop between views to move it' : 'Drop between groups to move it' },
      ...cancels,
    ],
    mark: drag.move && drag.over ? sidebarMark(drag.item, drag.over.spot, drag.over.section) : null,
  };
}

/** The sidebar drag's controls and drawing, over the store's state. */
export function sidebarDragControls(d: SidebarDragDeps) {
  return {
    startSidebarDrag: (item: Arranged, x: number, y: number) => start(d, item, x, y),
    sidebarDragOver: (x: number, y: number, at: SidebarDragState['over']) => over(d, x, y, at),
    endSidebarDrag: () => end(d),
    cancelSidebarDrag: () => void (d.state.sidebarDrag = null),
    sidebarDragView: () => view(d),
  };
}
