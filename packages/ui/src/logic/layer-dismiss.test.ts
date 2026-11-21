// [UI-50] B-107: a press outside an open menu or popover only closes it (`layer-dismiss.ts`), on a stand-in window and
// timers: Node's EventTarget and events.
import { describe, expect, it } from 'vitest';
import { dismissOnPressOutside, type LayerPress } from './layer-dismiss';
import { inCompletionList } from './press-outside';
import { LIFT_CLICK_MS } from './timing';

// An element as the check reads it: inside an open layer or not.
const el = (inLayer: boolean) => ({
  closest: (selector: string) => (inLayer && selector === '[data-dismissable-layer]' ? {} : null),
});
type El = ReturnType<typeof el>;

function host(inside?: (el: El) => boolean) {
  const win = new EventTarget();
  let next: { fn: () => void; ms: number } | null = null;
  const timers = {
    set: (fn: () => void, ms: number) => ((next = { fn, ms }), next),
    clear: (h: unknown) => void (h === next && (next = null)),
  };
  let closed = 0;
  const presses = dismissOnPressOutside<El>({ win, timers, close: () => void closed++, ...(inside ? { inside } : {}) });
  const stopped: number[] = [];
  const down = (pointerId: number, inLayer = false): LayerPress<El> => ({
    pointerId,
    target: el(inLayer),
    stopPropagation: () => void stopped.push(pointerId),
  });
  /** A window event of the pointer's: whether it went no further. */
  const send = (type: string, pointerId = 1) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { pointerId });
    win.dispatchEvent(e);
    return { stopped: e.cancelBubble, prevented: e.defaultPrevented }; // the window's stand-in has no tree: stopped is what the row would see
  };
  return {
    presses,
    down,
    send,
    stopped,
    closed: () => closed,
    fire: () => {
      const n = next;
      next = null;
      n?.fn();
    },
    pending: () => next?.ms ?? null,
  };
}

describe('a press outside an open layer (B-107)', () => {
  it('[UI-50] closes the layer as it goes down, and neither the press, its lift nor its click goes further', () => {
    const h = host();
    h.presses.down(h.down(1));
    expect(h.closed()).toBe(1);
    expect(h.stopped).toEqual([1]);
    expect(h.send('pointerup').stopped).toBe(true);
    expect(h.send('click')).toEqual({ stopped: true, prevented: true });
    expect(h.send('click').stopped).toBe(false); // one click: a later one is another tap's
  });

  it('[UI-50] a press inside the layer, or on another open layer (a picker it opened), is the layer’s own', () => {
    const h = host();
    h.presses.down(h.down(1, true));
    expect(h.closed()).toBe(0);
    expect(h.stopped).toEqual([]);
    expect(h.send('pointerup').stopped).toBe(false);
    expect(h.send('click').stopped).toBe(false);
  });

  it("[UI-25] B-118: what the owner names as inside (the sheet's completion list, outside every layer) is the layer's own too; the rest still only closes it", () => {
    const list = { closest: (selector: string) => (selector === '.qe-list' ? {} : null) };
    const h = host(inCompletionList);
    h.presses.down({ pointerId: 1, target: list, stopPropagation: () => void h.stopped.push(1) });
    expect([h.closed(), h.stopped]).toEqual([0, []]);
    expect(h.send('click').stopped).toBe(false);
    h.presses.down(h.down(2)); // a row under where the sheet was
    expect([h.closed(), h.stopped]).toEqual([1, [2]]);
    expect(h.send('pointerup', 2).stopped).toBe(true);
    expect(h.send('click').stopped).toBe(true);
  });

  it('[UI-50] R-351: only that pointer’s lift ends the press; another’s (WebKit’s mouse after a tap) goes through', () => {
    const h = host();
    h.presses.down(h.down(1));
    expect(h.send('pointerup', 2).stopped).toBe(false);
    expect(h.send('pointercancel', 2).stopped).toBe(false);
    expect(h.send('click').stopped).toBe(false); // no lift yet: no click swallowed
    expect(h.send('pointerup', 1).stopped).toBe(true);
    expect(h.send('click').stopped).toBe(true);
  });

  it('[UI-50] a finger’s press that scrolls (pointercancel) sends no click: nothing later is swallowed', () => {
    const h = host();
    h.presses.down(h.down(1));
    h.send('pointercancel', 1);
    expect(h.send('pointerup', 1).stopped).toBe(false); // a later lift, of another press
    expect(h.send('click').stopped).toBe(false);
  });

  it('[UI-50] a lift that sends no click swallows none after LIFT_CLICK_MS or the next press anywhere', () => {
    const h = host();
    h.presses.down(h.down(1));
    h.send('pointerup', 1);
    expect(h.pending()).toBe(LIFT_CLICK_MS);
    h.fire();
    expect(h.send('click').stopped).toBe(false);

    h.presses.down(h.down(1));
    h.send('pointerup', 1);
    h.send('pointerdown', 3); // the next tap
    expect(h.send('click').stopped).toBe(false);
  });

  it('[UI-50] when the layer’s owner goes, a press still down lets go of the window', () => {
    const h = host();
    h.presses.down(h.down(1));
    h.presses.dispose();
    expect(h.send('pointerup', 1).stopped).toBe(false);
    expect(h.send('click').stopped).toBe(false);
  });
});
