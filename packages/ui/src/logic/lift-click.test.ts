import { describe, expect, it } from 'vitest';
import { liftClickSwallower } from './lift-click';
import { LIFT_CLICK_MS } from './timing';

/** A window of its own and timers run by hand; `click` says whether a click there was swallowed (stopped and prevented). */
function host() {
  const win = new EventTarget();
  const pending = new Map<number, { fn: () => void; ms: number }>();
  let n = 0;
  const timers = {
    set: (fn: () => void, ms: number) => (pending.set(++n, { fn, ms }), n),
    clear: (h: unknown) => void pending.delete(h as number),
  };
  const click = () => {
    const e = new Event('click', { cancelable: true });
    win.dispatchEvent(e);
    return e.defaultPrevented && e.cancelBubble;
  };
  const fire = () => [...pending.values()].forEach((t) => t.fn());
  return { s: liftClickSwallower({ win, timers }), win, pending, click, fire };
}

describe('the click a lift that was no tap may send', () => {
  it('[UI-26] [UI-18] the next click after a swipe’s or a drag’s lift goes nowhere; the one after it is heard', () => {
    const h = host();
    h.s.start();
    expect(h.click()).toBe(true);
    expect(h.click()).toBe(false);
    expect(h.pending.size).toBe(0); // its timer ended with it
  });

  it('[UI-26] [UI-18] a lift that sent no click: the swallowing ends LIFT_CLICK_MS after it, never reaching a later tap', () => {
    const h = host();
    h.s.start();
    expect([...h.pending.values()].map((t) => t.ms)).toEqual([LIFT_CLICK_MS]);
    h.fire();
    expect(h.click()).toBe(false);
  });

  it('[UI-26] [UI-18] or at the next press anywhere, whichever comes first', () => {
    const h = host();
    h.s.start();
    h.win.dispatchEvent(new Event('pointerdown'));
    expect(h.pending.size).toBe(0);
    expect(h.click()).toBe(false);
  });

  it('stopped by hand, or stopped again, it hears nothing more', () => {
    const h = host();
    h.s.start();
    h.s.stop();
    h.s.stop();
    expect(h.click()).toBe(false);
    expect(h.pending.size).toBe(0);
  });
});
