// [UI-18] [UI-19] A drag of tasks as the pointer moves it, once a row's press has become one: over a sidebar view (its
// link's box) or over the list (its gap and row), the list scrolled at its edges meanwhile (ADR 191), then dropped or
// cancelled. What a drag moves and where it drops are the store's (`drag.ts`); its pointer's, `drag-pointer.ts`.
import { CALLOUT_OFFSET, inTaskList, useDragPointer, type Box } from '@cinnabar/ui/logic';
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
