// The whole store for unit tests (ADR 112): over the SQLite stand-in, with a fixed clock and this
// device's state in memory. Only test files import it (a dependency rule).
import { vi } from 'vitest';
import { errorsTo, reportLogFailure } from '../errors';
import { heldLog } from '../held-log';
import { memoryLog } from '../dev-wakes';
import type { WakeShell } from '../tauri-wakes';
import { connectionFor, instantMs, JUMP_NUMBERS } from '@cinnabar/core';
import { fixedClock, openTestCore, type TestCore } from '@cinnabar/core/testing';
import type { StorageAdapter, StorageFault, SyncStatus } from '@cinnabar/storage/adapter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { startTextSize, startTheme } from '@cinnabar/ui/logic';
import { browserKeeping, type BrowserFacts } from '../keep-data';
import { createAppStore, type AppStore } from '../store';
import type { AppOptions } from '../store-options';
import { createPageLife } from '../page-life';
import type { HistoryHost } from './phone-history';
import { selectedKey } from './property-settings';

/** A page shown from its load on, with no hide: a test's page, unless a test of the hide passes its own life. */
const SHOWN = { shown: true, hides: 0 } as const;
export interface TestStore {
  store: AppStore;
  /** A core over the store's storage, signing as the store does, for the test's own writes and reads (`readTask`, `core.task`). */
  core: TestCore;
  /** [UI-73] Storage faults the store reported: a test expects none unless it makes one. */
  faults: StorageFault[];
}

/** R-160: the key of the property Settings → Properties has selected (the store holds its id). */
export const selectedKeyOf = (store: AppStore) =>
  selectedKey(store.schema.value, store.state.settings.selectedProperty);

/** One task's pane as the side pane shows it, or null when it shows something else (R-86: tests read `pane`, as App.vue draws it). */
export function detailShown({ pane }: AppStore) {
  return pane.value?.kind === 'detail' ? pane.value.detail : null;
}

/** The pane for several tasks as the side pane shows it, or null. */
export function bulkShown({ pane }: AppStore) {
  return pane.value?.kind === 'bulk' ? pane.value.bulk : null;
}

/** [UI-02] [UI-94] The device values as the app starts them, applied nowhere: a test reads them from the store. */
const NO_THEME_HOST = { setTheme: () => undefined, systemDark: () => false, onSystemChange: () => () => undefined };
const NO_TEXT_SIZE_HOST = { setTextSize: () => undefined };

/**
 * The store's storage answering each query a turn later, as Evolu's worker does: the SQLite stand-in
 * answers within the same turn, so work that isn't awaited would still finish before a job ends.
 */
const answeringLater = (storage: StorageAdapter): StorageAdapter =>
  new Proxy(storage, {
    get: (target, name, receiver) =>
      name === 'query'
        ? async (q: Parameters<StorageAdapter['query']>[0]) => {
            await new Promise((next) => setTimeout(next, 0));
            return target.query(q);
          }
        : Reflect.get(target, name, receiver),
  });

/** A switch the test turns on to make the store's queries fail, as a storage failure would ([UI-73]). */
export interface QueryFailure {
  on: boolean;
}
const failingWhen = (storage: StorageAdapter, failure: QueryFailure): StorageAdapter =>
  new Proxy(storage, {
    get: (target, name, receiver) =>
      name === 'query'
        ? (q: Parameters<StorageAdapter['query']>[0]) =>
            failure.on ? Promise.reject(new Error('The test made this query fail.')) : target.query(q)
        : Reflect.get(target, name, receiver),
  });

/** Called before each query the store makes and after each write it makes, so a test can time a change from elsewhere against them (R-112). */
export type StorageEvents = (event: 'query' | 'wrote') => Promise<void> | void;
const reporting = (storage: StorageAdapter, on: StorageEvents): StorageAdapter =>
  new Proxy(storage, {
    get: (target, name, receiver) => {
      if (name === 'query')
        return async (q: Parameters<StorageAdapter['query']>[0]) => (await on('query'), target.query(q));
      if (name === 'mutate')
        return async (ops: Parameters<StorageAdapter['mutate']>[0]) => {
          await target.mutate(ops);
          await on('wrote');
        };
      return Reflect.get(target, name, receiver);
    },
  });

let windows = 0;
/** [UI-90] A window of its own for each store under test: only it is open, so a store started after another finds that one gone. */
function testWindow() {
  const id = `test-window-${++windows}`;
  return { id, open: async () => new Set([id]) };
}

/** [UI-23] This device's account for a store under test: local-only, its sync, joins and copies recorded in `calls`. */
export function testAccount(
  o: { relay?: string | null; paused?: boolean; join?: (phrase: string, relay: string) => Promise<void> } = {},
) {
  const calls: string[] = [];
  /** [UI-111] What the shell's mark was told, in order. */
  const marks: (string | null)[] = [];
  const listeners: ((status: SyncStatus) => void)[] = [];
  let connected = connectionFor(o.relay ? { relay: o.relay, paused: o.paused ?? false } : null); // as `openStorage` left it
  return {
    phrase: 'test words',
    relay: o.relay ?? null,
    paused: o.paused ?? false,
    calls,
    marks,
    remember: async (relay: string | null) => void marks.push(relay),
    /** As the app's connection: only a change of relay connects or closes (ADR 167). */
    follow: (relay: string | null) => {
      if (relay === connected) return;
      connected = relay;
      calls.push(relay === null ? 'disconnect' : `sync ${relay}`);
    },
    join: o.join ?? (async (phrase: string, relay: string) => void calls.push(`join ${phrase} ${relay}`)),
    erase: async () => void calls.push('erase'),
    copy: async (text: string) => void calls.push(`copy ${text}`),
    accountId: 'test-owner-id',
    /** [UI-76] Reports `none` at once; `report` sends what storage would next. */
    watchSyncStatus: (listener: (status: SyncStatus) => void) => {
      listeners.push(listener);
      listener({ state: 'none' });
      return () => undefined;
    },
    report: (status: SyncStatus) => listeners.forEach((listener) => listener(status)),
  };
}

/** [UI-113] A shell with no wake waiting, keeping what the page logs as `step detail`. */
export const loggingShell = (logged: string[]): WakeShell =>
  ({
    take: async () => null,
    ask: async () => undefined,
    alive: async () => undefined,
    ...memoryLog({ onLine: ({ step, detail }) => void logged.push(`${step} ${detail ?? ''}`) }),
    started: async () => null,
    onWake: async () => undefined,
    onEnded: async () => undefined,
  }) as unknown as WakeShell;

/** A browser on a Mac, no Safari tab on iOS ([UI-40], ADR 168). */
export const DESKTOP_BROWSER: BrowserFacts = { iosSafari: false, ios: false, installed: false };

/**
 * [UI-40] A browser for `keeping`: it keeps the data once `grant` is on (or `persisted`), and `asks` counts the asks.
 * `answer` holds an ask until the test settles it, as Firefox waits for the person.
 */
export function testKeeping(
  o: { persisted?: boolean; grant?: boolean; denied?: boolean; held?: boolean; host?: BrowserFacts } = {},
) {
  let persisted = o.persisted ?? false;
  const pending: ((granted: boolean) => void)[] = [];
  const browser = {
    asks: 0,
    persisted: async () => persisted,
    persist: () => {
      browser.asks += 1;
      if (o.held) return new Promise<boolean>((resolve) => pending.push((granted) => resolve((persisted = granted))));
      persisted = o.grant ?? false;
      return Promise.resolve(persisted);
    },
    /** Answers the asks held so far. */
    answer: (granted: boolean) => pending.splice(0).forEach((resolve) => resolve(granted)),
  };
  const permissions = { query: async () => ({ state: o.denied ? 'denied' : 'prompt' }) };
  return { browser, keeping: browserKeeping(browser, permissions, o.host ?? DESKTOP_BROWSER) };
}

/**
 * [UI-87] The browser's history in memory, answering a move a turn later as the browser does. `back` is the browser's
 * back or iOS's edge swipe; before the first entry it leaves the page (`left`), as a Safari tab does. `opened`: the
 * page's address as it was opened ([UI-124]).
 */
export function memoryHistory(opened = 'https://tasks.example.com/') {
  const depths = [0];
  let at = 0;
  let left = false;
  let address = opened; // [UI-124] the page's address as opened
  const listeners: ((depth: number) => void)[] = [];
  const host: HistoryHost = {
    address: () => address,
    showRoot: () => void (address = new URL('/', address).href),
    depth: () => depths[at] ?? 0,
    push: (depth) => {
      depths.splice(at + 1, Infinity, depth);
      at += 1;
    },
    go: (delta) =>
      queueMicrotask(() => {
        if (at + delta < 0) return void (left = true);
        at = Math.min(at + delta, depths.length - 1);
        for (const l of listeners) l(depths[at] ?? 0);
      }),
    onPop: (listener) => void listeners.push(listener),
  };
  return {
    host,
    back: () => host.go(-1),
    forward: () => host.go(1),
    go: host.go,
    depth: host.depth,
    length: () => depths.length,
    left: () => left,
    address: host.address,
  };
}

/** [UI-117] A build without the project's links (the tests' default, as the tests' builds have none). */
const NO_LINKS = { source: null, website: null, support: null };

/**
 * Opens the store as the app does, on a new account (its built-in views written, ADR 083); `options`
 * replace the defaults. `answersLater`: the store's queries are answered a turn later (`answeringLater`);
 * `failing`: they fail while its switch is on (`failingWhen`); `onStorage`: told of each query and write (`reporting`).
 */
export async function createTestStore(
  options: Partial<AppOptions> & { answersLater?: boolean; failing?: QueryFailure; onStorage?: StorageEvents } = {},
): Promise<TestStore> {
  const { answersLater, failing, onStorage, ...replaced } = options;
  const core = await openTestCore({ clock: options.clock ?? fixedClock() });
  const faults: StorageFault[] = [];
  const localState = replaced.localState ?? createMemoryLocalState();
  // [UI-113] ADR 243 decision 2: a fresh held writer for each store, over the log a test passes, and errors written to it
  const held =
    replaced.held ??
    (replaced.log ? heldLog(replaced.log, () => instantMs(core.ctx.clock.now()), reportLogFailure) : null);
  errorsTo(held);
  const store = await createAppStore({
    storage: [
      answersLater ? answeringLater : null,
      failing ? (s: StorageAdapter) => failingWhen(s, failing) : null,
      onStorage ? (s: StorageAdapter) => reporting(s, onStorage) : null,
    ].reduce((s, wrap) => (wrap ? wrap(s) : s), core.storage),
    localState,
    clock: core.ctx.clock,
    device: core.ctx.device,
    platform: 'mac',
    theme: await startTheme(NO_THEME_HOST, localState),
    textSize: await startTextSize(NO_TEXT_SIZE_HOST, localState),
    account: testAccount(),
    keeping: null,
    notifier: null,
    linker: null, // [UI-124] a test of the OS's addresses passes its own
    wakes: null,
    log: null,
    held,
    startTimes: { sinceLoad: () => 0, storageMs: 0, onShown: () => undefined }, // a test of the start's times passes its own
    life: { hiddenTotalMs: () => 0, loaded: SHOWN, mark: () => SHOWN, shownThroughout: (m) => m.shown }, // never hidden; a test of the hide passes its own
    version: 'test build',
    updates: null,
    newAccount: true,
    onFault: (fault) => void faults.push(fault),
    textFocused: () => false,
    watchMinute: () => undefined,
    windows: testWindow(),
    typeAhead: async () => undefined, // [CMD-28] a test of the type-ahead passes its own
    keyGlyphs: () => true, // [UI-86] a mouse and keys; a test of a touch passes its own
    arrangement: { phone: () => false, follow: () => undefined }, // the desktop's; a test of the phone passes its own
    pointer: { finger: () => false, follow: () => undefined }, // a mouse; a test of a finger passes its own (R-316)
    keyboard: { up: () => false, follow: () => undefined }, // [UI-121] no on-screen keyboard; a test of one passes its own
    history: memoryHistory().host, // [UI-87] a test of Back passes its own
    painted: async () => {}, // [UI-83] P2: a test of the order passes its own
    afterPaint: (then) => then(), // [CMD-33] painted at once; a test of the guard's paint passes its own
    about: {
      links: NO_LINKS,
      open: async () => undefined,
      licences: async () => [],
      openSource: async () => ({ groups: [], unfiled: [] }),
    }, // [UI-117] a test of About passes its own
    ...replaced,
  });
  return { store, core, faults };
}

type StoreOptions = Parameters<typeof createTestStore>[0];

/**
 * A store on the Inbox with these tasks, created in this order and refreshed (R-105); `task` adds
 * fields to each (tags, …). Returns their ids in the same order.
 */
export async function inboxWith(
  titles: readonly string[],
  options: StoreOptions & { task?: Omit<Parameters<TestCore['task']>[0], 'title'> } = {},
): Promise<TestStore & { ids: string[] }> {
  const { task, ...storeOptions } = options;
  const t = await createTestStore(storeOptions);
  await t.store.run('view.jump.1'); // the Inbox
  const ids: string[] = [];
  for (const title of titles) ids.push(await t.core.task({ ...task, title, inbox: true }));
  await t.store.testing.idle(); // the refresh the writes posted
  return { ...t, ids };
}

/** Selects these tasks as a click and ⌘-clicks do, with their rows loaded as the list loads them. */
export async function selectTasks(store: TestStore['store'], ids: string[]): Promise<void> {
  await store.rowsInView(ids);
  ids.forEach((id, i) => store.testing.select(id, i === 0 ? 'replace' : 'toggle'));
  await store.testing.idle(); // a command's target is pinned when queued (ADR 055)
}

/** [VIEW-18] ADR 266: saves a view grouped and sorted by do date, as Upcoming is, and opens it. */
export async function openByDoDate(t: TestStore): Promise<void> {
  await t.store.run('view.save', {
    view: {
      name: 'By do date',
      filter: { all: [] },
      group_by: { by: 'field', field: 'do_date' },
      sort: { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] },
    },
  });
  await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By do date')!.id);
  await t.store.testing.idle();
}

/** A select property Priority with the options P1, P2 and P3, created as Settings does; returns it as the schema holds it. */
export async function priorityProperty(t: TestStore) {
  await t.store.run('property.create', {
    key: 'priority',
    name: 'Priority',
    type: 'select',
    options: [{ label: 'P1' }, { label: 'P2' }, { label: 'P3' }],
  });
  const priority = (await t.core.schema()).properties.find((p) => p.key === 'priority')!;
  return { ...priority, options: priority.options! };
}

/**
 * A store with a text property Zone, one task in the north, and a view "North" on it (R-100): delete
 * the property and the view needs repair ([PROP-12], [PROP-18]). `open` opens the view as a click does.
 */
export async function northView(options: { open?: boolean } = {}): Promise<TestStore & { north: string }> {
  const t = await createTestStore();
  await t.store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
  await t.core.task({ title: 'Survey the north', props: { zone: 'north' } });
  await t.store.run('view.save', { view: { name: 'North', filter: { field: 'zone', op: 'eq', value: 'north' } } });
  await t.store.testing.idle();
  const north = t.store.state.views.find((v) => v.name === 'North')!.id;
  if (options.open) {
    await t.store.onViewContext(north);
    await t.store.testing.idle();
  }
  return { ...t, north };
}

/** ⌘n's command for a number a test works out ([CMD-02]: 1–9). */
export function jumpCommand(n: number) {
  const jump = JUMP_NUMBERS.find((j) => j === n);
  if (jump === undefined) throw new Error(`No pinned view has the number ${n}.`);
  return `view.jump.${jump}` as const;
}
/** Jumps to a built-in sidebar view by its name, with its ⌘ number. */
export const jumpTo = (store: AppStore, name: string) =>
  store.run(jumpCommand(store.sidebar.value.builtin.findIndex((v) => v.name === name) + 1));

/**
 * A view grouped by Priority, every task in it: "Trip" (P3) with "Notes" (P3), "Pack" (P1) and "Book" (P2), so Trip's own
 * row is in P3, and a dimmed copy of it heads Pack in P1 and Book in P2.
 */
export async function tripByPriority() {
  const t = await createTestStore();
  const { key, options } = await priorityProperty(t);
  const p = (label: string) => options.find((o) => o.label === label)!.id;
  await t.store.run('view.save', {
    view: { name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: key } },
  });
  await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
  const trip = await t.core.task({ title: 'Trip', props: { priority: p('P3') } });
  const sub = (title: string, label: string) => t.core.task({ title, parentId: trip, props: { priority: p(label) } });
  const [notes, pack, book] = [await sub('Notes', 'P3'), await sub('Pack', 'P1'), await sub('Book', 'P2')];
  await t.store.testing.idle();
  await t.store.rowsInView([trip, notes, pack, book]);
  const shown = () => t.store.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.key] : []));
  return { ...t, p, trip, notes, pack, book, shown };
}

/**
 * [UI-113] ADR 232 decision 7: what a marked account holds in every text field, the recovery phrase and the relay's
 * address included; no diagnostic line, nor the copy and its header, may hold `LOG_MARKER`.
 */
export const LOG_MARKER = 'zqxmark';
export const MARKED = {
  title: `${LOG_MARKER} title`,
  notes: `${LOG_MARKER} notes`,
  tag: `${LOG_MARKER}tag`,
  view: `${LOG_MARKER} view`,
  property: `${LOG_MARKER} property`,
  option: `${LOG_MARKER} option`,
  device: `${LOG_MARKER} device`,
  relay: `wss://${LOG_MARKER}.example.com`,
  phrase: `${LOG_MARKER} recovery phrase words`,
} as const;
/** The lines of `text` that hold the marker, in any case: none is the test's expectation. */
export const markedLines = (text: string): string[] =>
  text.split('\n').filter((line) => line.toLowerCase().includes(LOG_MARKER));

/**
 * Fake clocks from here on, `performance` going on from the real time already passed rather than from 0: a move the
 * store made while the test set up (its refresh of the tasks just written) was timed by the real clock, and a fake one
 * starting again at 0 would put that move's window in its future, ignoring a click it shouldn't (more so on a busy
 * machine, whose setup takes longer). The page's own clock never goes back.
 */
export function fakeClocks(toFake: ('setTimeout' | 'clearTimeout' | 'Date' | 'performance')[]): void {
  const real = performance.now();
  vi.useFakeTimers({ toFake });
  vi.advanceTimersByTime(Math.ceil(real)); // nothing is scheduled on the fake timers yet: this only moves the clocks
}

/** A page whose visibility the test sets, with its listeners. */
export function fakePage(loaded: DocumentVisibilityState = 'visible') {
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) =>
    void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(listener);
  const doc = { visibilityState: loaded, addEventListener: on };
  const fire = (type: string) => listeners.get(type)?.forEach((l) => l());
  const held: string[] = [];
  const locks = {
    request: (name: string, job?: () => unknown) => (
      held.push(name),
      job && name.endsWith(':kept-typing') ? Promise.resolve(job()) : new Promise<never>(() => undefined)
    ),
    query: async () => ({ held: [...held, 'evolu-leaderlock-x'].map((name) => ({ name })) }),
  };
  let ids = 0;
  let clock = 1_000;
  return {
    advance: (ms: number) => void (clock += ms),
    life: createPageLife({
      doc: doc as unknown as Document,
      win: { addEventListener: on } as unknown as Window,
      locks: locks as unknown as LockManager,
      newId: () => `w${++ids}`,
      now: () => clock,
    }),
    held,
    show: (state: DocumentVisibilityState) => ((doc.visibilityState = state), fire('visibilitychange')),
    fire,
  };
}
