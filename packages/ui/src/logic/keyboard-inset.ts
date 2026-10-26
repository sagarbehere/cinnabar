// [UI-88] [UI-25] The on-screen keyboard's height while it is up. iOS doesn't resize the page for its keyboard: it shrinks
// and moves the visual viewport, so the keyboard covers what of the layout viewport lies under the visual viewport's
// bottom. One rule for the sheets' token (`apps/app/src/keyboard.ts`) and the completion list's room (`shownViewport`).

/** The visual viewport as the rule reads it. */
export type VisualBox = { height: number; offsetTop: number };

/** The layout viewport's height under the visual viewport's bottom, in whole pixels: 0 with no keyboard up. */
export const keyboardInset = (layoutHeight: number, viewport: VisualBox): number =>
  Math.max(0, Math.round(layoutHeight - viewport.height - viewport.offsetTop));
