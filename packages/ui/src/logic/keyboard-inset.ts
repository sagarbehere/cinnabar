// [UI-88] [UI-25] The on-screen keyboard's height while it is up. iOS doesn't resize the page for its keyboard: it shrinks
// and moves the visual viewport, so the keyboard covers what of the layout viewport lies under the visual viewport's
// bottom. One rule, read against one height (the document element's, the layout viewport less a scrollbar), for the
// sheets' token (`apps/app/src/keyboard.ts`) and the completion list's room (`shownBox`, R-275); and one way to hear that
// what is shown moved (`followShown`, R-286).

/** The visual viewport as the rule reads it. */
export type VisualBox = { height: number; offsetTop: number };

/** The layout viewport's height under the visual viewport's bottom, in whole pixels: 0 with no keyboard up. */
export const keyboardInset = (layoutHeight: number, viewport: VisualBox): number =>
  Math.max(0, Math.round(layoutHeight - viewport.height - viewport.offsetTop));

/** The layout viewport, as the document element measures it. */
export type LayoutBox = { clientWidth: number; clientHeight: number };

/** What the person sees of the layout viewport, in its coordinates (where `position: fixed` places): its width, and its top and bottom. */
export interface ShownBox {
  top: number;
  bottom: number;
  width: number;
}

/**
 * [CMD-43] [UI-25] The shown part: from the visual viewport's top (iOS scrolls it down to a field) to its bottom (the
 * on-screen keyboard's top while it is up); the whole layout viewport in a browser without one.
 */
export function shownBox(layout: LayoutBox, viewport: VisualBox | null | undefined): ShownBox {
  if (!viewport) return { top: 0, bottom: layout.clientHeight, width: layout.clientWidth };
  return { top: Math.max(0, Math.round(viewport.offsetTop)), bottom: layout.clientHeight - keyboardInset(layout.clientHeight, viewport), width: layout.clientWidth };
}

/** What `followShown` listens on: an `EventTarget`'s add and remove. */
export type Listened = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * [UI-88] [CMD-43] R-286: calls `onMove` whenever what is shown moves: the visual viewport resizing or scrolling (the
 * on-screen keyboard, iOS scrolling to a field) and, given `around`, its window resizing and anything in it scrolling
 * but what `ignore` says (a list's own scroll). A browser without a visual viewport has only the window's. Returns the
 * cleanup, which removes every listener it added.
 */
export function followShown(viewport: Listened | null | undefined, onMove: () => void, around?: { win: Listened; ignore: (target: EventTarget | null) => boolean }): () => void {
  const scrolled = (e: Event) => void (around?.ignore(e.target) || onMove());
  const heard: [Listened, 'resize' | 'scroll', (e: Event) => void, boolean][] = [];
  if (viewport) heard.push([viewport, 'resize', onMove, false], [viewport, 'scroll', onMove, false]);
  if (around) heard.push([around.win, 'resize', onMove, false], [around.win, 'scroll', scrolled, true]); // capturing: a scroll doesn't bubble
  for (const [on, type, listener, capture] of heard) on.addEventListener(type, listener, { capture });
  return () => {
    for (const [on, type, listener, capture] of heard) on.removeEventListener(type, listener, { capture });
  };
}
