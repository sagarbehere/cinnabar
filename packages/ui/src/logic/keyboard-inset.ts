// [UI-88] [UI-25] The on-screen keyboard's height while it is up. iOS doesn't resize the page for its keyboard: it shrinks
// and moves the visual viewport, so the keyboard covers what of the layout viewport lies under the visual viewport's
// bottom. One rule, read against one height (the document element's, the layout viewport less a scrollbar), for the
// sheets' token (`apps/app/src/keyboard.ts`); what is shown, measured once from `.shown-area` for the placed popovers and
// the completion list (`shownPadding`, `shownFrom`, R-275, R-303); and one way to hear that
// what is shown moved (`followShown`, R-286).

import { inject, type InjectionKey } from 'vue';

/** The visual viewport as the rule reads it. */
export type VisualBox = { height: number; offsetTop: number };

/** The layout viewport's height under the visual viewport's bottom, in whole pixels: 0 with no keyboard up. */
export const keyboardInset = (layoutHeight: number, viewport: VisualBox): number =>
  Math.max(0, Math.round(layoutHeight - viewport.height - viewport.offsetTop));

/**
 * [UI-121] [UI-88] Whether the on-screen keyboard is up: it takes some of the layout viewport's height from what is shown,
 * however far iOS scrolled the visual viewport down to a field. Not `keyboardInset` above 0: a field at the page's bottom
 * scrolls what is shown down by the whole keyboard, so nothing of the layout viewport lies under it while it is up
 * (ADR 261 decision 4 as amended).
 */
export const keyboardShown = (layoutHeight: number, viewport: Pick<VisualBox, 'height'>): boolean =>
  Math.round(layoutHeight - viewport.height) > 0;

/** The layout viewport, as the document element measures it. */
export type LayoutBox = { clientWidth: number; clientHeight: number };

/** What the person sees of the layout viewport, in its coordinates (where `position: fixed` places): its width, and its top and bottom. */
export interface ShownBox {
  top: number;
  bottom: number;
  width: number;
}

/** [UI-88] How far iOS scrolled the visual viewport down to a field (`--shown-top`, I2), in whole pixels: 0 in a browser without one. */
export const shownTop = (viewport: VisualBox | null | undefined): number =>
  Math.max(0, Math.round(viewport?.offsetTop ?? 0));

/**
 * [CMD-43] [UI-25] [UI-88] R-303: what is shown, from the placed popovers' one reading of it (`shownPadding`): below the
 * top inset and how far iOS scrolled, above the on-screen keyboard; the whole layout viewport in a story.
 */
export const shownFrom = (padding: ShownPadding, layout: LayoutBox): ShownBox => ({
  top: padding.top,
  bottom: layout.clientHeight - padding.bottom,
  width: layout.clientWidth,
});

/** What `followShown` listens on: an `EventTarget`'s add and remove. */
export type Listened = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * [UI-88] [CMD-43] R-286: calls `onMove` whenever what is shown moves: the visual viewport resizing or scrolling (the
 * on-screen keyboard, iOS scrolling to a field) and, given `around`, its window resizing and anything in it scrolling
 * but what `ignore` says (a list's own scroll). A browser without a visual viewport has only the window's. Returns the
 * cleanup, which removes every listener it added.
 */
export function followShown(
  viewport: Listened | null | undefined,
  onMove: () => void,
  around?: { win: Listened; ignore: (target: EventTarget | null) => boolean },
): () => void {
  const scrolled = (e: Event) => void (around?.ignore(e.target) || onMove());
  const heard: [Listened, 'resize' | 'scroll', (e: Event) => void, boolean][] = [];
  if (viewport) heard.push([viewport, 'resize', onMove, false], [viewport, 'scroll', onMove, false]);
  if (around) heard.push([around.win, 'resize', onMove, false], [around.win, 'scroll', scrolled, true]); // capturing: a scroll doesn't bubble
  for (const [on, type, listener, capture] of heard) on.addEventListener(type, listener, { capture });
  return () => {
    for (const [on, type, listener, capture] of heard) on.removeEventListener(type, listener, { capture });
  };
}

/** A placed popover's room from the window's edges: the top inset (and how far iOS scrolled down) above, the keyboard below. */
export type ShownPadding = { top: number; bottom: number };

/**
 * [UI-88] The iPad check's K1, B-81: what is shown, as a placed popover's padding from the window's edges, measured from
 * `.shown-area` (app.css: below the top inset, above the on-screen keyboard) whenever what is shown moves; a popover or
 * menu passes it to Reka as `collision-padding`, so it keeps inside and is placed again as the keyboard comes and goes.
 */
export const shownPadding = (
  area: Pick<Element, 'getBoundingClientRect'>,
  layout: Pick<LayoutBox, 'clientHeight'>,
): ShownPadding => {
  const r = area.getBoundingClientRect();
  return { top: Math.max(0, Math.round(r.top)), bottom: Math.max(0, Math.round(layout.clientHeight - r.bottom)) };
};

/** The app provides what is shown; none in a story, where the window's edges are the bounds. */
export const SHOWN_PADDING: InjectionKey<() => ShownPadding> = Symbol('shown padding');

export const useShownPadding = (): (() => ShownPadding) => inject(SHOWN_PADDING, () => ({ top: 0, bottom: 0 }));
