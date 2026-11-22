// [UI-115] A view's or a sidebar group's drag in the sidebar: the press that starts it, what the pointer is over, and the mark.
import { describe, expect, it } from 'vitest';
import { createSidebarPress, SIDEBAR_SECTION, sidebarMark, sidebarSpotAt, type DrawnPart } from './sidebar-drag';
import { DRAG_START_PX } from './timing';

/** A pressed element as `closest` finds its view or its group's heading (Node has no DOM). */
const on = (data: { viewId?: string; groupId?: string }) => ({
  closest: (sel: string) =>
    sel === '[data-view-id]' && data.viewId
      ? { dataset: { viewId: data.viewId } }
      : sel === '[data-group-id]' && data.groupId
        ? { dataset: { groupId: data.groupId } }
        : null,
});
const pointer = (type: string, o: { x?: number; target?: unknown; kind?: string; button?: number; id?: number } = {}) =>
  Object.assign(new Event(type), {
    clientX: o.x ?? 0,
    clientY: 0,
    pointerType: o.kind ?? 'mouse',
    button: o.button ?? 0,
    pointerId: o.id ?? 1,
  }) as unknown as PointerEvent;

function press(drags = true) {
  const win = new EventTarget();
  const started: unknown[] = [];
  const p = createSidebarPress({ drags: () => drags, started: (item) => void started.push(item), win });
  const down = (o: Parameters<typeof pointer>[1]) =>
    p.down(Object.defineProperty(pointer('pointerdown', o), 'target', { value: o?.target }));
  const move = (x: number, id = 1) => win.dispatchEvent(pointer('pointermove', { x, id }));
  const up = () => win.dispatchEvent(pointer('pointerup'));
  return { down, move, up, started };
}

describe('[UI-115] a press in the sidebar', () => {
  it('a mouse’s press on a view or a heading drags it once it moves the drag distance; less is a click', () => {
    const p = press();
    p.down({ target: on({ viewId: 'v' }) });
    p.move(DRAG_START_PX - 1);
    expect(p.started).toEqual([]);
    p.move(DRAG_START_PX, 2); // another pointer's move is no part of it
    expect(p.started).toEqual([]);
    p.move(DRAG_START_PX);
    expect(p.started).toEqual([{ view: 'v' }]);
    p.move(DRAG_START_PX * 3); // started once
    expect(p.started).toHaveLength(1);
    p.down({ target: on({ groupId: 'g' }) });
    p.up();
    p.move(DRAG_START_PX * 2); // let go first: a click
    expect(p.started).toHaveLength(1);
  });

  it('nothing drags under a finger, on the phone, by another button, or off a view and a heading', () => {
    const p = press();
    p.down({ target: on({ viewId: 'v' }), kind: 'touch' });
    p.move(20);
    p.down({ target: on({ viewId: 'v' }), button: 2 });
    p.move(20);
    p.down({ target: on({}) });
    p.move(20);
    const phone = press(false);
    phone.down({ target: on({ viewId: 'v' }) });
    phone.move(20);
    expect([...p.started, ...phone.started]).toEqual([]);
  });
});

describe('[UI-115] what a drag over the sidebar is over', () => {
  const parts: DrawnPart[] = [
    {
      section: SIDEBAR_SECTION.builtin,
      box: { top: 0, bottom: 60 },
      items: [
        { on: { view: 'today' }, box: { top: 0, bottom: 30 } },
        { on: { view: 'inbox' }, box: { top: 32, bottom: 60 } },
      ],
    },
    {
      section: 'g',
      box: { top: 62, bottom: 162 },
      items: [
        { on: { heading: 'g' }, box: { top: 62, bottom: 100 } },
        { on: { view: 'a' }, box: { top: 102, bottom: 130 } },
        { on: { view: 'b' }, box: { top: 132, bottom: 162 } },
      ],
    },
  ];
  it('the item nearest the pointer (a gap is its neighbour’s), its halves and its section’s', () => {
    expect(sidebarSpotAt(parts, 115)).toEqual({
      spot: { on: { view: 'a' }, upper: true, sectionUpper: false },
      section: 'g',
    });
    expect(sidebarSpotAt(parts, 31)?.spot.on).toEqual({ view: 'today' });
    expect(sidebarSpotAt(parts, 61)?.section).toBe(SIDEBAR_SECTION.builtin);
    expect(sidebarSpotAt(parts, 70)).toEqual({
      spot: { on: { heading: 'g' }, upper: true, sectionUpper: true },
      section: 'g',
    });
    expect(sidebarSpotAt([], 10)).toBeNull();
  });

  it('marks a view’s drop at a view’s edge or on a heading; a group’s at its section’s edge', () => {
    const spot = (o: { view?: string; heading?: string | null }, upper: boolean, sectionUpper: boolean) => ({
      on: o.view ? { view: o.view } : { heading: o.heading ?? null },
      upper,
      sectionUpper,
    });
    expect(sidebarMark({ view: 'x' }, spot({ view: 'a' }, false, true), 'g')).toEqual({ view: 'a', edge: 'bottom' });
    expect(sidebarMark({ view: 'x' }, spot({ heading: null }, true, true), SIDEBAR_SECTION.saved)).toEqual({
      heading: null,
    });
    expect(sidebarMark({ group: 'h' }, spot({ view: 'a' }, false, true), 'g')).toEqual({ section: 'g', edge: 'top' });
    expect(sidebarMark({ group: 'h' }, spot({ view: 'today' }, true, true), SIDEBAR_SECTION.builtin)).toEqual({
      section: SIDEBAR_SECTION.builtin,
      edge: 'bottom',
    });
    expect(sidebarMark({ group: 'h' }, spot({ heading: null }, false, false), SIDEBAR_SECTION.saved)).toEqual({
      section: SIDEBAR_SECTION.saved,
      edge: 'top',
    });
  });
});
