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
  it('[UI-115] a mouse’s press on a view or a heading drags it once it moves the drag distance; less is a click', () => {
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

  it('[UI-115] nothing drags under a finger, on the phone, by another button, or off a view and a heading', () => {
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
  const at = (top: number, bottom: number) => ({ top, bottom });
  const parts: DrawnPart[] = [
    {
      box: at(0, 60),
      items: [
        { on: { view: 'today' }, box: at(0, 30) },
        { on: { view: 'inbox' }, box: at(32, 60) },
      ],
    },
    {
      box: at(62, 162),
      items: [
        { on: { heading: 'g' }, box: at(62, 100) },
        { on: { view: 'a' }, box: at(102, 130) },
        { on: { view: 'b' }, box: at(132, 162) },
      ],
    },
  ];
  it('[UI-115] the item nearest the pointer (a gap is its neighbour’s), its halves and its section’s', () => {
    expect(sidebarSpotAt(parts, 115)).toEqual({ on: { view: 'a' }, upper: true, sectionUpper: false });
    expect(sidebarSpotAt(parts, 31)?.on).toEqual({ view: 'today' });
    expect(sidebarSpotAt(parts, 61)?.on).toEqual({ view: 'inbox' });
    expect(sidebarSpotAt(parts, 70)).toEqual({ on: { heading: 'g' }, upper: true, sectionUpper: true });
    expect(sidebarSpotAt([], 10)).toBeNull();
  });

  it('[UI-115] marks where core’s move puts it: a view at a view’s edge or on its section’s heading; a group at a section’s edge', () => {
    const view = { kind: 'view', id: 'x', group: 'g', dir: 'up' } as const;
    expect(sidebarMark({ ...view, position: { before: 'a' } })).toEqual({ view: 'a', edge: 'top' });
    expect(sidebarMark({ kind: 'viewTo', id: 'x', group: 'h', position: { after: 'b' } })).toEqual({
      view: 'b',
      edge: 'bottom',
    });
    expect(sidebarMark({ ...view, position: 'last' })).toEqual({ heading: 'g' });
    expect(sidebarMark({ kind: 'viewTo', id: 'x', group: null, position: 'last' })).toEqual({ heading: null });
    const group = { kind: 'group', id: 'h', dir: 'up' } as const;
    expect(sidebarMark({ ...group, position: { before: 'g' } })).toEqual({ section: 'g', edge: 'top' });
    expect(sidebarMark({ ...group, position: { after: 'g' } })).toEqual({ section: 'g', edge: 'bottom' });
    expect(sidebarMark({ ...group, position: 'first' })).toEqual({ section: SIDEBAR_SECTION.builtin, edge: 'bottom' });
    expect(sidebarMark({ ...group, position: 'last' })).toEqual({ section: SIDEBAR_SECTION.saved, edge: 'top' });
  });
});
