// What the store is built from (`createAppStore`): storage, this device's hosts, and what the page injects, as the
// store reads no `window` or `document` (ADR 112).
import type { HeldLog } from './held-log';
import type { Clock, KeyPlatform } from '@cinnabar/core';
import type { OpenSourceList, ProjectLinks } from '@cinnabar/core/app-info';
import type { StorageAdapter } from '@cinnabar/storage';
import type { LocalState, StorageFault } from '@cinnabar/storage/adapter';
import type { DeviceValue, ThemePreference } from '@cinnabar/ui/logic';
import type { Arrangement, Pointer } from './arrangement';
import type { Keyboard } from './keyboard';
import type { Saved } from './download';
import type { PageLife } from './page-life';
import type { DataKeeping } from './keep-data';
import type { Linker } from './linker';
import type { Notifier } from './notifier';
import type { JobListener } from './job-measure';
import type { Runner } from './runner';
import type { AppUpdates } from './service-worker';
import type { CommandDeps } from './state/commands';
import type { HistoryHost } from './state/phone-history';
import type { SyncAccount } from './state/sync';
import type { TypingDeps } from './state/typing';
import type { DiagnosticLog, WakeShell } from './tauri-wakes';
import type { EvoluTrace } from './state/wakes';

export interface AppOptions {
  storage: StorageAdapter;
  localState: LocalState;
  clock: Clock;
  /**
   * The page's life (`page-life.ts`): all the time it has been hidden, the job measure's (ADR 223); whether it was shown
   * from a moment on, the start's line ("started hidden" for a page loaded hidden, as for a wake) and the click guard's
   * late paint. In tests, shown from the load on.
   */
  life: Pick<PageLife, 'hiddenTotalMs' | 'loaded' | 'mark' | 'shownThroughout'>;
  device: string;
  platform: KeyPlatform;
  /** The device's theme preference ([UI-02], [UI-22]), applied on the root (`startTheme`). */
  theme: DeviceValue<ThemePreference>;
  /** [UI-94] The device's text size, applied on the root (`startTextSize`). */
  textSize: DeviceValue<number>;
  /** Saves a file for the user (the JSON export). */
  download?: (name: string, text: string) => Promise<Saved>;
  /** [UI-117] Help → About's links: the build's (ADR 235 decision 5), how one opens (`links.ts`), and the licence texts. */
  about: {
    links: ProjectLinks;
    open: (url: string) => Promise<void>;
    /** ADR 235 decision 6: the licence texts, bundled, loaded the first time *Licence* opens (`licence-texts.ts`). */
    licences: () => Promise<readonly { title: string; text: string }[]>;
    /** ADR 235 decision 8: *All open-source licences*, made with the build, loaded the first time it opens. */
    openSource: () => Promise<OpenSourceList>;
  };
  /** [VIEW-02] This device has just created the account: its built-in views are written now, once (ADR 083). */
  newAccount: boolean;
  /** [UI-23] This device's account: its phrase, its relay as opened, and how it syncs and joins (`storage.ts`). */
  account: SyncAccount & { relay: string | null; paused: boolean };
  /** [UI-40] The browser's half of keeping the data (`keep-data.ts`); null in a native app (the host's `keeping`), or where nothing lasts. */
  keeping: DataKeeping | null;
  /** [UI-106] [UI-108] The OS's half of reminders (`notifier.ts`): the shell's, where the host offers one; null in a browser ([UI-107]). */
  notifier: Notifier | null;
  /** [UI-124] The OS's half of a task's address (`linker.ts`): the shell's, where the host offers one; null in a browser. */
  linker: Linker | null;
  /** [UI-108] [UI-113] ADR 208: iOS's background wakes, through the shell; null elsewhere. */
  wakes: WakeShell | null;
  /** [UI-113] The diagnostic log, where one is kept (iOS, the Mac: ADR 242's amendment decision 5); null elsewhere. */
  log: DiagnosticLog | null;
  /** [UI-113] ADR 243 decision 2: the one writer of the lines that can repeat (repairs), over `log`; null without one. */
  held: HeldLog | null;
  /**
   * [UI-113] ADR 243 decision 6: the time since the page loaded (`performance.now()`), which the start's line and sync's
   * after it are judged by, how long the storage took to open, before the store (`App.vue`), and each showing of the
   * page, at which sync's line after the start is judged again (a page iOS froze).
   */
  startTimes: { sinceLoad: () => number; storageMs: number; onShown: (listener: () => void) => void };
  /** [UI-82] Which build this is as Help → About says it (`versionText`): the diagnostics' header names it. */
  version: string;
  /** [UI-81] The service worker's new versions (`service-worker.ts`); null in a native app (the host's `updates`). */
  updates: AppUpdates | null;
  /** [UI-73] A write storage reported failed (`StorageWriteError`, Q72): the banner. Required, so none is dropped (R-340). */
  onFault: (fault: StorageFault) => void;
  /** [CMD-28] Whether a text field has the focus (`isTextField`, ADR 102): `editing`, and the countdown's pause ([UI-17]). */
  textFocused: () => boolean;
  /** [UI-86] Whether key glyphs show now (`input-mode.ts`): reactive, so the menus, the palette and the drag's hint follow it. */
  keyGlyphs: () => boolean;
  /** [UI-83] ADR 172: the window's arrangement, phone or desktop (`arrangement.ts`); injected, as the store reads no `window`. */
  arrangement: Arrangement;
  /** R-316, D96: the window's main pointer (`arrangement.ts`'s `windowPointer`); injected, as the arrangement. */
  pointer: Pointer;
  /** [UI-121] Whether the on-screen keyboard is up (`keyboard.ts`'s `followKeyboard`, the one measure); injected, as the pointer. */
  keyboard: Keyboard;
  /** [UI-83] [UI-84] P2: resolves once what the page shows now has been painted (`windowPainted`); injected, as the store reads no `window`. */
  painted: () => Promise<void>;
  /** [CMD-33] ADR 242's amendment: calls back once what the page shows now has been painted (`afterPaint`); injected, as the store reads no `window`. */
  afterPaint: (then: () => void) => void;
  /** [CMD-33] ADR 242's amendment, decision 4: whether the click guard only watches (`CLICK_GUARD_WATCHES`), noting in the diagnostic log. */
  clickGuardWatches: boolean;
  /** [UI-87] ADR 172 decision 3: the browser's history (`history.ts`), whose entries let iOS's edge swipe and the browser's back reach Back; injected, as the store reads no `window`. */
  history: HistoryHost;
  /** [CMD-28] B-58 (D63): types a character into the field a key before it opened, once it has the focus (`type-ahead.ts`); injected, as the store reads no `document`. */
  typeAhead: CommandDeps['typeAhead'];
  /**
   * Waits a test shortens (`devTimings`): how long a task that stops matching stays in place ([UI-17];
   * else LINGER_MS), how long a click waits for a second ([UI-55], [UI-69]; else DOUBLE_CLICK_MS) and how long a lost
   * connection reads as syncing ([UI-76]; else LOST_GRACE_MS).
   */
  timings?: { lingerMs?: number; doubleClickMs?: number; lostGraceMs?: number };
  /** [UI-100] [DATA-03] Calls `moved` at each minute while the page is shown, and as it is shown again (ui's `createMinute`); injected, as the store reads no `document` (ADR 112). Each is the minute's turn: a new day and a jump of the clock are noticed there (R-453). */
  watchMinute: (moved: () => void) => void;
  /** [UI-90] This window and the app's windows open now (`PageLife`), for the text each keeps while hidden. */
  windows: TypingDeps['windows'];
  /** Dev only: lets an end-to-end test hold the queue (`exposeQueueHold`, ADR 055); injected, as the store reads no `window` (ADR 112). */
  exposeQueue?: (post: Runner['post']) => void;
  /** [UI-113] ADR 224's amendment: what Evolu did and, in the iOS build, the measure's stages, written with a slow job's line (`deviceTraceFor`). */
  trace?: EvoluTrace;
  /** Dev only: each job's queries and rows against its ceilings (`jobCeilings`, ADR 186), a listener on the measure (ADR 226). */
  jobCosts?: JobListener;
}
