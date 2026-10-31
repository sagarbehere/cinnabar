// [UI-90] ADR 175 decision 1: the page's lifecycle, owned here alone. The app is hidden when the page's visibility goes
// to hidden (switched away from, locked, minimised, the app switcher: measured on the owner's iPhone, ADR 175), with
// `pagehide` as a second chance as the page goes; shown when it is visible again. Nothing else listens to these.
// [UI-90] Each window also has an id, and holds a lock named for it while it lives, so another window can tell which
// windows are still open (what a gone one kept may come back; an open one still holds its own).
import type { OneAtATime } from '@cinnabar/core';
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import { logRaw } from './errors';

const WINDOW_LOCK = `${STORAGE_NAME}:window:`;

/** Who hears the page being hidden and shown (today's check, the new version's, the store). */
export interface PageLife {
  /** Whether the page is shown now. */
  shown: () => boolean;
  onShown: (listener: () => void) => void;
  onHidden: (listener: () => void) => void;
  /** [SYNC-24] The browser says it is back online (ADR 185). */
  onOnline: (listener: () => void) => void;
  /** This window's id, for this page's life. */
  window: string;
  /** The ids of the app's windows open now on this device, this one among them. */
  openWindows: () => Promise<ReadonlySet<string>>;
  /** Runs a job on what the windows keep together while no other window runs one (a Web Lock). */
  oneAtATime: OneAtATime;
}

/** What the module reads of the page: its visibility, and the events. */
export interface PageEvents {
  doc: Pick<Document, 'visibilityState' | 'addEventListener'>;
  win: Pick<Window, 'addEventListener'>;
  locks: Pick<LockManager, 'request' | 'query'>;
  /** A new window's id (`crypto.randomUUID`). */
  newId: () => string;
}

export function createPageLife({ doc, win, locks, newId }: PageEvents): PageLife {
  const id = newId();
  locks.request(`${WINDOW_LOCK}${id}`, () => new Promise<never>(() => undefined)) // held until the page goes
    .catch((error: unknown) => logRaw('holding this window’s lock', error)); // then a later start may take its text (D84)
  const shown: (() => void)[] = [];
  const hidden: (() => void)[] = [];
  const hide = () => {
    for (const listener of hidden) listener();
  };
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') return hide();
    for (const listener of shown) listener();
  });
  win.addEventListener('pagehide', hide); // swiped closed: after a hidden already, so its listeners run twice and keep the same
  const online: (() => void)[] = [];
  win.addEventListener('online', () => {
    for (const listener of online) listener();
  });
  return {
    shown: () => doc.visibilityState === 'visible',
    onShown: (listener) => void shown.push(listener),
    onHidden: (listener) => void hidden.push(listener),
    onOnline: (listener) => void online.push(listener),
    window: id,
    oneAtATime: (job) => locks.request(`${STORAGE_NAME}:kept-typing`, job),
    openWindows: async () => new Set(((await locks.query()).held ?? []).flatMap((l) => (l.name?.startsWith(WINDOW_LOCK) ? [l.name.slice(WINDOW_LOCK.length)] : []))),
  };
}
