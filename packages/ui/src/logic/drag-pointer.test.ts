// [UI-18] [UI-19] A drag's pointer (`drag-pointer.ts`), on a stand-in window and timers: Node's EventTarget and events.
import { describe, expect, it } from 'vitest';
import { createDragPointer } from './drag-pointer';
import { LIFT_CLICK_MS } from './timing';

function host(o: { fails?: boolean; listBottom?: number } = {}) {
  const win = new EventTarget();
  let next: { fn: () => void; ms: number } | null = null;
  const timers = {
    set: (fn: () => void, ms: number) => ((next = { fn, ms }), next),
    clear: (h: unknown) => void (h === next && (next = null)),
  };
  const log: string[] = [];
  let frame: (() => void) | null = null;
  const failures: unknown[] = [];
  const drag = createDragPointer({
    win,
    timers,
    moved: (e) => void log.push(`move ${e.clientX}`),
    ended: (drop) => (
      log.push(drop ? 'drop' : 'cancel'),
      o.fails ? Promise.reject(new Error('no')) : Promise.resolve()
    ),
    failed: (error) => void failures.push(error),
    dragging: (on) => void log.push(on ? 'dragging' : 'still'),
    list: {
      box: () => (o.listBottom === undefined ? null : { top: 0, bottom: o.listBottom, left: 0, right: 400 }),
      scrollBy: () => true,
    }, // the edges' speeds: `edge-scroll.test.ts`
    frames: { next: (run) => ((frame = run), run), cancel: () => void (frame = null) },
  });
  const pointer = (type: string, x = 0, y = 0, pointerId = 1) =>
    Object.assign(new Event(type, { cancelable: true }), {
      clientX: x,
      clientY: y,
      pointerId,
    }) as unknown as PointerEvent;
  const runFrame = () => {
    const run = frame;
    frame = null;
    run?.();
  };
  const clickSwallowed = () => {
    const click = new Event('click', { cancelable: true });
    win.dispatchEvent(click);
    return click.defaultPrevented;
  };
  return {
    drag,
    win,
    log,
    failures,
    pointer,
    clickSwallowed,
    framePending: () => frame !== null,
    runFrame,
    fire: () => {
      const n = next;
      next = null;
      n?.fn();
    },
    pending: () => next?.ms ?? null,
  };
}

describe('a drag’s pointer (R-326)', () => {
  it('[UI-18] the press’s own position is its first move; the window’s moves follow until the lift drops it, then none', async () => {
    const h = host();
    h.drag.start(h.pointer('pointerdown', 1));
    h.win.dispatchEvent(h.pointer('pointermove', 2));
    h.win.dispatchEvent(h.pointer('pointerup', 2));
    h.win.dispatchEvent(h.pointer('pointermove', 3));
    h.win.dispatchEvent(h.pointer('pointerup', 3));
    await Promise.resolve();
    expect(h.log).toEqual(['dragging', 'move 1', 'move 2', 'still', 'drop']);
  });

  it('[UI-18] ADR 191: held at the list’s bottom edge, each frame scrolls the list and moves the drag again at the pointer’s last point; its end stops the frames', async () => {
    const h = host({ listBottom: 800 });
    h.drag.start(h.pointer('pointerdown', 10, 400));
    h.win.dispatchEvent(h.pointer('pointermove', 20, 800));
    h.runFrame();
    h.runFrame();
    expect(h.log).toEqual(['dragging', 'move 10', 'move 20', 'move 20', 'move 20']);
    h.win.dispatchEvent(h.pointer('pointerup', 20, 800));
    await Promise.resolve();
    expect(h.framePending()).toBe(false);
    h.runFrame();
    expect(h.log.slice(-2)).toEqual(['still', 'drop']);
  });

  it('[UI-18] R-357: another pointer’s move, lift and cancel (WebKit’s mouse while a finger drags) neither move nor end the drag; its own lift drops it', async () => {
    const h = host({ listBottom: 800 });
    h.drag.start(h.pointer('pointerdown', 10, 400));
    h.win.dispatchEvent(h.pointer('pointermove', 99, 800, 2)); // at the bottom edge: no scroll from it either
    h.win.dispatchEvent(h.pointer('pointerup', 99, 800, 2));
    h.win.dispatchEvent(h.pointer('pointercancel', 99, 800, 2));
    h.runFrame(); // the start's own: at 400, not near an edge, so it scrolls nothing and moves nothing again
    expect([h.log, h.framePending()]).toEqual([['dragging', 'move 10'], false]);
    h.win.dispatchEvent(h.pointer('pointermove', 20, 400));
    h.win.dispatchEvent(h.pointer('pointerup', 20, 400));
    await Promise.resolve();
    expect(h.log).toEqual(['dragging', 'move 10', 'move 20', 'still', 'drop']);
  });

  it('[UI-18] a pointercancel or a key ends it without a drop', async () => {
    const viaPointer = host();
    viaPointer.drag.start(viaPointer.pointer('pointerdown'));
    viaPointer.win.dispatchEvent(viaPointer.pointer('pointercancel'));
    const viaKey = host();
    viaKey.drag.start(viaKey.pointer('pointerdown'));
    await viaKey.drag.end(false);
    viaKey.win.dispatchEvent(viaKey.pointer('pointerup'));
    for (const h of [viaPointer, viaKey]) expect(h.log).toEqual(['dragging', 'move 0', 'still', 'cancel']);
  });

  it('[UI-19] the drop’s click (on a sidebar view under it) is swallowed, once; one that never comes takes no later click (the swipe’s protections)', () => {
    const h = host();
    h.drag.start(h.pointer('pointerdown'));
    h.win.dispatchEvent(h.pointer('pointerup'));
    expect([h.clickSwallowed(), h.clickSwallowed()]).toEqual([true, false]);
    h.drag.start(h.pointer('pointerdown'));
    h.win.dispatchEvent(h.pointer('pointerup'));
    expect(h.pending()).toBe(LIFT_CLICK_MS);
    h.fire();
    expect(h.clickSwallowed()).toBe(false);
    h.drag.start(h.pointer('pointerdown'));
    h.win.dispatchEvent(h.pointer('pointerup'));
    h.win.dispatchEvent(h.pointer('pointerdown')); // a press elsewhere, at once
    expect(h.clickSwallowed()).toBe(false);
  });

  it('[UI-18] a drop that fails is reported, not left unhandled (R-121)', async () => {
    const h = host({ fails: true });
    h.drag.start(h.pointer('pointerdown'));
    h.win.dispatchEvent(h.pointer('pointerup'));
    await new Promise((r) => setTimeout(r));
    expect(h.failures).toHaveLength(1);
  });
});
