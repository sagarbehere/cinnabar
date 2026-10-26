import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shownBox } from './keyboard-inset';
import { LIST_MAX_HEIGHT, LIST_RIGHT_ROOM, listPlacement } from './list-placement';

const viewport = { top: 0, bottom: 800, width: 1200 };
/** A row near the top of the window, and one near its foot. */
const high = { top: 100, bottom: 130 };
const low = { top: 700, bottom: 730 };

describe('[UI-68] where the completion list goes', () => {
  it('[UI-68] under the row, 4px below it, its left edge at the caret', () => {
    expect(listPlacement({ anchorLeft: 300, row: high, viewport, contentHeight: 200 })).toEqual({ left: 300, top: 134, maxHeight: 360 });
  });

  it('[UI-68] at most 360px tall, and never closer than 8px to the window’s foot', () => {
    expect(listPlacement({ anchorLeft: 300, row: high, viewport, contentHeight: 900 }).maxHeight).toBe(LIST_MAX_HEIGHT);
    const tight = { top: 500, bottom: 530 };
    // 258px below, 488px above: a list of 250px fits below and stays there
    const placed = listPlacement({ anchorLeft: 300, row: tight, viewport, contentHeight: 250 });
    expect(placed).toEqual({ left: 300, top: 534, maxHeight: 258 });
    expect(viewport.bottom - (placed.top + placed.maxHeight)).toBe(8);
  });

  it('[UI-68] above the row when it doesn’t fit below and there is more room above, its foot 4px above the row', () => {
    // 58px below, 688px above
    const placed = listPlacement({ anchorLeft: 300, row: low, viewport, contentHeight: 200 });
    expect(placed).toEqual({ left: 300, top: 700 - 4 - 200, maxHeight: 360 });
    expect(placed.top + Math.min(200, placed.maxHeight)).toBe(low.top - 4);
  });

  it('[UI-68] above, a list taller than the room there stops 8px from the window’s top', () => {
    const row = { top: 212, bottom: 242 };
    const short = { top: 0, bottom: 260, width: 1200 }; // 6px below, 200px above
    expect(listPlacement({ anchorLeft: 300, row, viewport: short, contentHeight: 300 })).toEqual({ left: 300, top: 8, maxHeight: 200 });
  });

  it('[UI-68] stays under the row when it doesn’t fit either way but there is as much room below', () => {
    const row = { top: 290, bottom: 310 }; // 278px above and below: a 360px list fits neither
    const placed = listPlacement({ anchorLeft: 300, row, viewport: { top: 0, bottom: 600, width: 1200 }, contentHeight: 600 });
    expect(placed).toEqual({ left: 300, top: 314, maxHeight: 278 });
  });

  it('[UI-68] before the list is drawn, it is taken as 360px tall', () => {
    // 300px below: a list of unknown height (taken as 360) doesn't fit, and there's more room above
    const row = { top: 470, bottom: 488 };
    expect(listPlacement({ anchorLeft: 300, row, viewport, contentHeight: undefined }).top).toBe(470 - 4 - 360);
  });

  it('[UI-68] its left edge at least 8px from the window’s left and with room for the list on its right', () => {
    expect(listPlacement({ anchorLeft: 2, row: high, viewport, contentHeight: 100 }).left).toBe(8);
    expect(listPlacement({ anchorLeft: 1100, row: high, viewport, contentHeight: 100 }).left).toBe(1200 - 330);
  });

  it('[UI-68] the room kept on the right is the list’s widest (its token, which EntryField draws with) and 10px', () => {
    const tokens = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');
    const widest = /--completion-max-width: (\d+)px;/.exec(tokens);
    expect(widest, 'tokens.css names the list’s widest in px').not.toBeNull();
    expect(Number(widest?.[1]) + 10).toBe(LIST_RIGHT_ROOM);
    const list = readFileSync(new URL('../components/EntryField.vue', import.meta.url), 'utf8');
    expect(list).toMatch(/\.qe-list\.popover \{[^}]*max-width: var\(--completion-max-width\);/);
  });
});

describe('[CMD-43] [UI-25] the room the completion list has (B-71, R-275)', () => {
  const phone = { clientWidth: 390, clientHeight: 844 };
  it('is what the person sees: the visual viewport’s top to its bottom, the on-screen keyboard’s top; the window’s without one', () => {
    expect(shownBox(phone, { height: 508, offsetTop: 0 })).toEqual({ top: 0, bottom: 508, width: 390 });
    expect(shownBox(phone, { height: 508, offsetTop: 40 })).toEqual({ top: 40, bottom: 548, width: 390 }); // iOS scrolled the visual viewport to a field
    expect(shownBox({ clientWidth: 1265, clientHeight: 800 }, null)).toEqual({ top: 0, bottom: 800, width: 1265 }); // the document element's: less a scrollbar
  });

  it('a field near the keyboard: the list goes above it rather than behind the keyboard', () => {
    const viewport = shownBox(phone, { height: 508, offsetTop: 0 });
    expect(listPlacement({ anchorLeft: 20, row: { top: 440, bottom: 480 }, viewport, contentHeight: 200 }).top).toBeLessThan(440);
  });

  it('above, in a visual viewport scrolled down, it stops 8px under the top the person sees, not the window’s', () => {
    const viewport = shownBox(phone, { height: 508, offsetTop: 200 }); // 200..708 shown
    const placed = listPlacement({ anchorLeft: 20, row: { top: 500, bottom: 540 }, viewport, contentHeight: 600 }); // 156px below, 288px above what is shown
    expect(placed).toEqual({ left: 20, top: 208, maxHeight: 288 }); // from the window's top it would be 488px, and start off screen
    expect(placed.top - viewport.top).toBe(8);
  });
});
