// ADR 186 decision 4: the palette commands `npm run perf:sweep` can't reach, by the arrangements where it can't, each
// with its reason. Apart from the sweep so a unit test (`tests/integration/sweep-not-reached.test.ts`) can hold it to the
// registry on every commit: a command offered in one arrangement and never in the other is excused for the other here,
// or the sweep fails days later, at the next scoped review.
import type { BareCommandId } from '../../packages/core/src/commands/args';

/** The sweep's two runs: the desktop's arrangement under a mouse, and the phone's under a finger (`playwright.sweep.config.ts`). */
export type Arrangement = 'desktop' | 'phone';

/** Palette commands the sweep can't reach, by the arrangements where it can't, each with its reason. */
export const NOT_REACHED: Partial<Record<BareCommandId, readonly Arrangement[]>> = {
  // by id: a command renamed or gone leaves an entry that doesn't compile
  // Offered only while this device syncs: the sweep's app has no relay.
  'sync.pause': ['desktop', 'phone'],
  'sync.resume': ['desktop', 'phone'],
  'sync.addDevice': ['desktop', 'phone'],
  'sync.remove': ['desktop', 'phone'],
  // [UI-81] Offered only while a new version waits: the tests block the service worker, and only the Mac's release build asks for one to download.
  'app.update': ['desktop', 'phone'],
  'app.downloadUpdate': ['desktop', 'phone'],
  'app.hideUpdate': ['desktop', 'phone'],
  // [UI-83] Offered only in the phone's arrangement (`ctx.phone`); *Select* and *Done selecting* also under a finger (`touchFirst`), which the sweep's desktop (a mouse) isn't.
  'app.back': ['desktop'],
  'view.showViews': ['desktop'],
  'selection.start': ['desktop'],
  'selection.done': ['desktop'],
  // [CMD-50] The side pane's ×: the phone's panes are screens, which Back closes.
  'pane.close': ['phone'],
  // [UI-86] Not offered in the phone's arrangement, which no keyboard comes with: Help there has no shortcuts' page.
  'help.shortcuts': ['phone'],
  // Offered on a view out of the sidebar; *Unpin from sidebar* is timed, and its undo, which pins it again, with it.
  'view.pin': ['desktop', 'phone'],
  // [VIEW-17] Offered on a pinned task's view while the task is in the Trash: the same restore as the Trash's *Restore*, timed there.
  'view.restoreTask': ['desktop', 'phone'],
};
