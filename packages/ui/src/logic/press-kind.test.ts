import { describe, expect, it } from 'vitest';
import { byMouse, dragThreshold, ownPointer, pressListeners } from './press-kind';
import { DRAG_START_PX } from './timing';

/** A pointer event of `type` from pointer `id`. */
const pointer = (type: string, id: number) => Object.assign(new Event(type), { pointerId: id });

describe('what a press is made with', () => {
  it('a mouse’s (a trackpad’s reads as one) is, a finger’s or a pen’s is not', () => {
    expect(['mouse', 'touch', 'pen', ''].map((pointerType) => byMouse({ pointerType }))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});

describe('the one pointer a press follows', () => {
  it('owns the events of the pointer held, none of another’s, and none once forgotten or before a hold', () => {
    const p = ownPointer();
    expect(p.owns({ pointerId: 1 })).toBe(false);
    p.hold({ pointerId: 1 });
    expect([p.owns({ pointerId: 1 }), p.owns({ pointerId: 2 }), p.owns(new Event('click'))]).toEqual([
      true,
      false,
      false,
    ]);
    p.forget();
    expect(p.owns({ pointerId: 1 })).toBe(false);
  });

  it('an event with no pointer held from follows none', () => {
    const p = ownPointer();
    p.hold(new Event('keydown'));
    expect(p.owns(new Event('keydown'))).toBe(false);
  });
});

describe('a press’s moves, lift and cancel on the window', () => {
  it('heard from the held pointer only, the events given only, from the hold until forgotten', () => {
    const win = new EventTarget();
    const heard: string[] = [];
    const press = pressListeners(win, {
      pointermove: (e) => void heard.push(`move ${(e as PointerEvent).pointerId}`),
      pointerup: () => void heard.push('up'),
    });
    win.dispatchEvent(pointer('pointermove', 1)); // before the hold
    press.hold(pointer('pointerdown', 1));
    win.dispatchEvent(pointer('pointermove', 1));
    win.dispatchEvent(pointer('pointermove', 2)); // another pointer's (WebKit's mouse at a tap)
    win.dispatchEvent(pointer('pointercancel', 1)); // not asked for
    win.dispatchEvent(pointer('pointerup', 1));
    press.forget();
    win.dispatchEvent(pointer('pointermove', 1));
    expect(heard).toEqual(['move 1', 'up']);
  });

  it('heard with the options given (capture), and removed with them', () => {
    const calls: string[] = [];
    const win = {
      addEventListener: (type: string, _: unknown, o?: { capture: boolean }) =>
        void calls.push(`add ${type} ${o?.capture}`),
      removeEventListener: (type: string, _: unknown, o?: { capture: boolean }) =>
        void calls.push(`remove ${type} ${o?.capture}`),
    } as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>;
    const press = pressListeners(win, { pointerup: () => undefined }, { capture: true });
    press.hold(pointer('pointerdown', 1));
    press.forget();
    expect(calls).toEqual(['add pointerup true', 'remove pointerup true']);
  });
});

describe('a press that becomes a drag', () => {
  it('[UI-18] [UI-115] gives what was pressed once, the first time it has moved DRAG_START_PX; a shorter move stays a click', () => {
    const d = dragThreshold<string>();
    d.press('row a', { x: 10, y: 10 });
    expect(d.move({ x: 10 + DRAG_START_PX - 1, y: 10 })).toBeNull();
    expect(d.held()).toBe(true);
    expect(d.move({ x: 10, y: 10 + DRAG_START_PX })).toBe('row a');
    expect(d.move({ x: 50, y: 50 })).toBeNull(); // once
    expect(d.held()).toBe(false);
  });

  it('[UI-18] [UI-115] a press on nothing draggable, or one released, never becomes a drag', () => {
    const d = dragThreshold<string>();
    d.press(null, { x: 0, y: 0 });
    expect([d.held(), d.move({ x: 50, y: 0 })]).toEqual([false, null]);
    d.press('row a', { x: 0, y: 0 });
    d.release();
    expect(d.move({ x: 50, y: 0 })).toBeNull();
  });
});
