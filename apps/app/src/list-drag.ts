// [UI-18] [UI-19] A drag of tasks as the pointer moves it, once a row's press has become one: over a sidebar view (its
// link's box) or over the list (its gap and row), the list scrolled at its edges meanwhile (ADR 191), then dropped or
// cancelled. [UI-115] A view's or a sidebar group's drag in the sidebar likewise. What a drag moves and where it drops are
// the store's (`drag.ts`, `sidebar-drag.ts`); its pointer's, `drag-pointer.ts`.
import type { Arranged } from '@cinnabar/core';
import {
  CALLOUT_OFFSET,
  inTaskList,
  sidebarSpotAt,
  useDragPointer,
  type Box,
  type DrawnPart,
} from '@cinnabar/ui/logic';
import type { AppStore } from './store';

/** What a drag reads of the task list (`TaskList.vue`'s exposed parts). */
export interface DragList {
  hitTest: (x: number, y: number) => { gap: number; hovered: number } | null;
  indentPx: () => number;
  box: () => Box | null;
  scrollBy: (dy: number) => boolean;
}

/** The app's drag: `startDrag` from the list's `drag-start`, `cancelDrag` by a key (Esc); the list takes the focus back after a drop. */
export function useListDrag(
  store: () => AppStore | null,
  list: () => DragList | undefined,
  focusList: () => Promise<void>,
) {
  const drag = useDragPointer({
    moved,
    ended: async (drop) => {
      const s = store();
      if (!s) return;
      if (!drop) return s.cancelDrag();
      await s.endDrag();
      await focusList();
    },
    failed: (error) => store()?.showProblem(error, 'Drop'),
    list: { box: () => list()?.box() ?? null, scrollBy: (dy) => list()?.scrollBy(dy) ?? false }, // ADR 191: scrolled at its edges
  });

  /** The pointer moved: over a sidebar view, over the list, or elsewhere. */
  function moved(e: PointerEvent) {
    const s = store();
    if (!s?.state.drag) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const link = el?.closest<HTMLElement>('[data-view-id]');
    if (link) {
      const box = link.getBoundingClientRect();
      s.dragOver(e.clientX, e.clientY, {
        viewId: link.dataset.viewId!,
        x: box.right + CALLOUT_OFFSET.x,
        y: box.top + CALLOUT_OFFSET.y,
      });
      return;
    }
    const shown = list();
    const hit = inTaskList(el) && shown ? shown.hitTest(e.clientX, e.clientY) : null;
    s.dragOver(e.clientX, e.clientY, hit && shown ? { ...hit, indent: shown.indentPx() } : null);
  }

  return {
    startDrag(id: string, e: PointerEvent) {
      store()!.startDrag(id, e.clientX, e.clientY);
      drag.start(e);
    },
    cancelDrag: () => drag.end(false),
  };
}

/** What a drag in the sidebar reads of it (`Sidebar.vue`'s exposed parts): the views' box and scroll. */
export interface DragSidebar {
  box: () => Box | null;
  scrollBy: (dy: number) => boolean;
}

/** [UI-115] The sidebar's parts as drawn (`data-sidebar-part`), each with its views' and heading's boxes. */
function drawnParts(): DrawnPart[] {
  return [...document.querySelectorAll<HTMLElement>('[data-sidebar-part]')].map((part) => ({
    section: part.dataset.sidebarPart ?? '',
    box: part.getBoundingClientRect(),
    items: [...part.querySelectorAll<HTMLElement>('[data-view-id], [data-heading]')].map((el) => ({
      on: el.dataset.viewId !== undefined ? { view: el.dataset.viewId } : { heading: el.dataset.heading || null },
      box: el.getBoundingClientRect(),
    })),
  }));
}

/**
 * [UI-115] A view's or a group's drag in the sidebar, from the sidebar's `drag-start`, as the pointer moves it: over the
 * views (their box), the spot nearest the pointer; elsewhere, none. `cancel` by a key (Esc).
 */
export function useSidebarDrag(store: () => AppStore | null, sidebar: () => DragSidebar | undefined) {
  const drag = useDragPointer({
    moved: (e) => {
      const s = store();
      if (!s?.state.sidebarDrag) return;
      const box = sidebar()?.box();
      const inside =
        box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
      s.sidebarDragOver(e.clientX, e.clientY, inside ? sidebarSpotAt(drawnParts(), e.clientY) : null);
    },
    ended: async (drop) => {
      const s = store();
      if (!s) return;
      if (!drop) return s.cancelSidebarDrag();
      await s.endSidebarDrag();
    },
    failed: (error) => store()?.showProblem(error, 'Drop'),
    list: { box: () => sidebar()?.box() ?? null, scrollBy: (dy) => sidebar()?.scrollBy(dy) ?? false }, // scrolled at its edges
  });
  return {
    startSidebarDrag(item: Arranged, e: PointerEvent) {
      store()!.startSidebarDrag(item, e.clientX, e.clientY);
      drag.start(e);
    },
    cancelSidebarDrag: () => drag.end(false),
  };
}
