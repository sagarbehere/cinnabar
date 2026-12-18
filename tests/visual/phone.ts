// ADR 174 decision 3, R-323: the snapshots at the phone's width. Every story is drawn there too, in the phone's
// arrangement under a finger, but the desktop's own: a new story is covered unless it says why the phone never shows it.

/** The visual config's phone project (390px, `playwright.visual.config.ts`). */
export const PHONE_PROJECT = 'phone';

/** Stories the phone never shows, by title, each with its reason; one that names no story fails the run. */
export const DESKTOP_ONLY: Readonly<Record<string, string>> = {
  DragOverlay:
    "its stories draw a drag over the sidebar's views, which the phone has none of (its views are a screen of their own, [UI-19]); a finger's drag there (ADR 191) is end to end, `phone-drag.spec.ts`",
  AppShell:
    "the desktop's three panes side by side; the phone shows one part at a time (ADR 172), drawn by its screens' stories",
};

/**
 * B-97: stories whose phone has variants of its own: only those whose title matches `only` are drawn at the phone's
 * width, each story with its reason; one that names no story, or whose `only` matches none of its variants, fails the run.
 */
export const PHONE_VARIANTS: Readonly<Record<string, { only: RegExp; why: string }>> = {
  SettingsScreen: {
    only: /^the phone/,
    why: "on the phone Settings is a stack of screens (ADR 172, D74), drawn by its phone variants; the others are the desktop's list beside its panel",
  },
};

/**
 * [UI-121] Variants drawn on the phone only, by their story's title, each with its reason: a state the desktop never
 * shows. One that names no story, or whose `only` matches none of its variants, fails the run.
 */
export const PHONE_ONLY_VARIANTS: Readonly<Record<string, { only: RegExp; why: string }>> = {
  PickerDialog: {
    only: /^the phone/,
    why: "a date picker with the on-screen keyboard up sets its calendar aside in the phone's arrangement only (ADR 261); the desktop's never does",
  },
};

/** What the page is marked with before a story mounts: the phone's arrangement and a finger (`arrangement.ts`'s attributes). */
export const PHONE_MARKS = { 'data-arrangement': 'phone', 'data-pointer': 'coarse' } as const;
