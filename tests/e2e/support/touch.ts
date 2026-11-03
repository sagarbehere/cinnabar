// [UI-50] R-206: a touch press as iOS sends it: pointer events only, never a `contextmenu`.
import type { ElementHandle, Locator } from '@playwright/test';
import { DRAG_START_PX, LONG_PRESS_MS } from '../../../packages/ui/src/logic/timing';

/** Presses `target` with a finger, near its left edge. Returns the element held (an open menu hides the rest from the accessibility tree) and the event's fields. */
async function pressDown(target: Locator) {
  await target.scrollIntoViewIfNeeded(); // a finger presses what is on the screen: a press dispatched off it places a menu off it too
  const box = await target.boundingBox();
  if (!box) throw new Error('the pressed element isn’t on screen');
  const held = await target.elementHandle();
  const at = { pointerType: 'touch', isPrimary: true, button: 0, clientX: box.x + 20, clientY: box.y + box.height / 2, bubbles: true };
  await held.dispatchEvent('pointerdown', at);
  return { held, at };
}

/** A tap with a finger, as iOS sends it on something that takes no focus: the focus stays where it was. */
export async function tap(target: Locator): Promise<void> {
  const { held, at } = await pressDown(target);
  await held.dispatchEvent('pointerup', at);
}

/** B-107: a finger's tap as iOS delivers it to `target` whatever covers it or turns pointer events off: its pointer events, then the click. */
export async function tapAsIOSDelivers(target: ElementHandle): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('the tapped element isn’t on screen');
  const at = { pointerType: 'touch', isPrimary: true, pointerId: 7, button: 0, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true };
  await target.dispatchEvent('pointerdown', at);
  await target.dispatchEvent('pointerup', at);
  await target.dispatchEvent('click', { clientX: at.clientX, clientY: at.clientY, bubbles: true });
}

/** A long-press: held until `opens` shows, then let go. */
export async function longPress(target: Locator, opens: Locator): Promise<void> {
  const { held, at } = await pressDown(target);
  await opens.waitFor();
  await held.dispatchEvent('pointerup', at);
}

/** A long-press on `target`, the finger then moved by `dy` once `opens` shows. Returns its lift: a drag ends there. */
export async function pressAndMove(target: Locator, dy: number, opens: Locator): Promise<() => Promise<void>> {
  const { held, at } = await pressDown(target);
  await opens.waitFor();
  const to = { ...at, clientY: at.clientY + dy };
  await held.dispatchEvent('pointermove', to);
  return () => held.dispatchEvent('pointerup', to);
}

/** A press held past a long-press's time that `ends` before it acts: let go at once, or moved as a scroll moves; returns once the long-press would have acted. */
export async function pressThat(target: Locator, ends: 'lets go' | 'scrolls'): Promise<void> {
  const { held, at } = await pressDown(target);
  if (ends === 'lets go') await held.dispatchEvent('pointerup', at);
  else await held.dispatchEvent('pointermove', { ...at, clientY: at.clientY + DRAG_START_PX * 3 });
  await target.page().waitForTimeout(LONG_PRESS_MS * 2);
  if (ends === 'scrolls') await held.dispatchEvent('pointercancel', at);
}

/** Holds a press past a long-press's time where nothing should open, then lets go. */
export async function holdWhereNothingOpens(target: Locator): Promise<void> {
  const { held, at } = await pressDown(target);
  await target.page().waitForTimeout(LONG_PRESS_MS * 2);
  await held.dispatchEvent('pointerup', at);
}
