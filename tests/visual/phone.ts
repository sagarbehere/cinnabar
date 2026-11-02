// ADR 174 decision 3, R-323: the snapshots at the phone's width. Every story is drawn there too, in the phone's
// arrangement under a finger, but the desktop's own: a new story is covered unless it says why the phone never shows it.

/** The visual config's phone project (390px, `playwright.visual.config.ts`). */
export const PHONE_PROJECT = 'phone';

/** Stories the phone never shows, by title, each with its reason; one that names no story fails the run. */
export const DESKTOP_ONLY: Readonly<Record<string, string>> = {
  DragOverlay: 'the phone has no drag (Q93): a row moves by its menu or a swipe',
};

/** What the page is marked with before a story mounts: the phone's arrangement and a finger (`arrangement.ts`'s attributes). */
export const PHONE_MARKS = { 'data-arrangement': 'phone', 'data-pointer': 'coarse' } as const;
