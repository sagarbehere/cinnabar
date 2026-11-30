// [UI-50] [UI-85] [UI-69] A task row's gestures together (`row-gestures.ts`), on a stand-in window and timers: Node's EventTarget and events.
import { describe, expect, it } from 'vitest';
import { rowGestures, type RowGestureDeps } from './row-gestures';
import { LONG_PRESS_MS } from './timing';

/** Timers a test runs by hand, by their wait. */
function fakeTimers() {
  const pending = new Map<number, { fn: () => void; ms: number }>();
  let n = 0;
  return {
    timers: {
      set: (fn: () => void, ms: number) => (pending.set(++n, { fn, ms }), n),
      clear: (h: unknown) => void pending.delete(h as number),
    },
    /** Runs the timers waiting `ms`. */
    fire: (ms: number) => [...pending].filter(([, t]) => t.ms === ms).forEach(([h, t]) => (pending.delete(h), t.fn())),
  };
}

/** A window that keeps which listeners are on it (a removal of one never added changes nothing, as on a real one). */
function countedWindow() {
  const win = new EventTarget();
  const on = new Set<string>();
  const ids = new Map<unknown, number>();
  const idOf = (fn: unknown) => ids.get(fn) ?? (ids.set(fn, ids.size), ids.size - 1);
  const keyOf = (type: string, fn: unknown, o?: boolean | AddEventListenerOptions | EventListenerOptions) =>
    `${type} ${idOf(fn)} ${typeof o === 'object' ? !!o.capture : !!o}`;
  return {
    win: {
      addEventListener: (...a: Parameters<EventTarget['addEventListener']>) => (
        on.add(keyOf(...a)),
        win.addEventListener(...a)
      ),
      removeEventListener: (...a: Parameters<EventTarget['removeEventListener']>) => (
        on.delete(keyOf(...a)),
        win.removeEventListener(...a)
      ),
      dispatchEvent: (e: Event) => win.dispatchEvent(e),
    },
    listening: () => on.size,
  };
}

function list(o: { selecting?: boolean; selection?: string[]; phone?: boolean } = {}) {
  const t = fakeTimers();
  const w = countedWindow();
  const done: string[] = [];
  let ready = () => {};
  const d: RowGestureDeps = {
    waitMs: 300,
    selection: () => o.selection ?? [],
    editing: () => false,
    menuOpen: () => false,
    phone: () => o.phone ?? true,
    selecting: () => o.selecting ?? false,
    select: (key, mode) => void done.push(`select ${key} ${mode}`),
    rename: (key) => void done.push(`rename ${key}`),
    openPane: () => void done.push('pane'),
    open: (key) => void done.push(`open ${key}`),
    dragStart: (id) => void done.push(`drag ${id}`),
    finger: () => true,
    swiped: (key, way) => void done.push(`swiped ${key} ${way}`),
    beforeMenu: (key) => (done.push(`before menu ${key}`), new Promise<void>((r) => (ready = r))),
  };
  const g = rowGestures(d, {
    win: w.win,
    timers: t.timers,
    widthOf: () => 390,
    rightClick: (target, x, y) =>
      void done.push(`right-click ${(target as unknown as { name: string }).name} ${x},${y}`),
  });
  const target = { name: 'row a', closest: () => null } as unknown as EventTarget;
  /** A finger's press on row `key` at (30, 40), held until it lifts, then let go. */
  const holdAndLift = (key: string) => {
    const down = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 30, clientY: 40, target };
    g.press.down(down as unknown as PointerEvent, key, key.split('@')[0] as string);
    t.fire(LONG_PRESS_MS);
    w.win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 30, clientY: 40 }));
  };
  return { g, t, w, done, holdAndLift, ready: () => ready() };
}

/** A plain click on the title of row `key`. */
const titleClick = (key: string) => ({
  key,
  shift: false,
  toggle: false,
  onTitle: true,
  at: { x: 0, y: 0 },
  detail: 1,
  inputAt: 0,
});

describe('a task row’s gestures, together', () => {
  it('[UI-50] [UI-83] a row lifted and let go opens its menu, as a right-click at the press, once the row is selected', async () => {
    const l = list();
    l.holdAndLift('a@p1');
    expect(l.done).toEqual(['before menu a@p1']);
    l.ready();
    await Promise.resolve();
    expect(l.done).toEqual(['before menu a@p1', 'right-click row a 30,40']);
  });

  it('[UI-50] a new press anywhere before the row is selected drops the menu: it never opens late', async () => {
    const l = list();
    l.holdAndLift('a@p1');
    l.w.win.dispatchEvent(new Event('pointerdown'));
    l.ready();
    await Promise.resolve();
    expect(l.done).toEqual(['before menu a@p1']);
  });

  it('[UI-85] in the selection mode a lifted row is added or taken out, as a tap does', () => {
    const l = list({ selecting: true });
    l.holdAndLift('a@p1');
    expect(l.done).toEqual(['select a@p1 toggle']);
  });

  it('[UI-69] a click on the title of the one selected task’s row, drawn in a group, opens the row editor after the wait', () => {
    const l = list({ phone: false, selection: ['a'] });
    l.g.intent.click(titleClick('a@p1'));
    expect(l.done).toEqual(['select a@p1 replace']);
    l.t.fire(300);
    expect(l.done).toEqual(['select a@p1 replace', 'rename a@p1']);
  });

  it('[UI-69] [UI-50] once the list goes, a click’s wait ends and nothing more is heard on the window', () => {
    const l = list({ phone: false, selection: ['a'] });
    expect(l.w.listening()).toBeGreaterThan(0);
    l.g.intent.click(titleClick('a@p1'));
    l.g.dispose();
    l.t.fire(300);
    expect(l.done).toEqual(['select a@p1 replace']);
    expect(l.w.listening()).toBe(0);
  });
});
