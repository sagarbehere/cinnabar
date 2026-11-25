// [UI-50] R-206: a touch press as iOS sends it: pointer events only, never a `contextmenu`. ADR 191: on the phone and
// wherever the main pointer is a finger, a finger held on a task row lifts it (`liftRow`): moved, it drags; let go, its menu opens.
import type { ElementHandle, Locator } from '@playwright/test';
import { DRAG_START_PX } from '../../../packages/ui/src/logic/timing';
import { pastLongPress } from './timing';

/** Presses `target` with a finger, near its left edge. Returns the element held (an open menu hides the rest from the accessibility tree) and the event's fields. */
async function pressDown(target: Locator) {
  await target.scrollIntoViewIfNeeded(); // a finger presses what is on the screen: a press dispatched off it places a menu off it too
  const box = await target.boundingBox();
  if (!box) throw new Error('the pressed element isn’t on screen');
  const held = await target.elementHandle();
  const at = {
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    clientX: box.x + 20,
    clientY: box.y + box.height / 2,
    bubbles: true,
  };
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
  const at = {
    pointerType: 'touch',
    isPrimary: true,
    pointerId: 7,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
    bubbles: true,
  };
  await target.dispatchEvent('pointerdown', at);
  await target.dispatchEvent('pointerup', at);
  await target.dispatchEvent('click', { clientX: at.clientX, clientY: at.clientY, bubbles: true });
}

/** A long-press: held until `opens` shows, then let go (a task row under a finger lifts instead: `liftAndLetGo`). */
export async function longPress(target: Locator, opens: Locator): Promise<void> {
  const { held, at } = await pressDown(target);
  await opens.waitFor();
  await held.dispatchEvent('pointerup', at);
}

/** A long-press on `target` where the main pointer is a mouse, the finger then moved by `dy` once `opens` shows. Returns its lift: a drag ends there. */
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
  await target.page().waitForTimeout(pastLongPress());
  if (ends === 'scrolls') await held.dispatchEvent('pointercancel', at);
}

/** Holds a press past a long-press's time where nothing should open, then lets go. */
export async function holdWhereNothingOpens(target: Locator): Promise<void> {
  const { held, at } = await pressDown(target);
  await target.page().waitForTimeout(pastLongPress());
  await held.dispatchEvent('pointerup', at);
}

/** ADR 191: a finger held on a task row until the row lifts. Returns its moves (to a point, in steps, as a finger goes) and its lift. */
export async function liftRow(target: Locator) {
  const { held, at } = await pressDown(target);
  await target.page().locator('.slot.lifted').waitFor();
  let now = at;
  return {
    async moveTo(to: { x?: number; y: number }, steps = 8) {
      const from = now;
      for (let step = 1; step <= steps; step++) {
        now = {
          ...from,
          clientX: from.clientX + (((to.x ?? from.clientX) - from.clientX) * step) / steps,
          clientY: from.clientY + ((to.y - from.clientY) * step) / steps,
        };
        await held.dispatchEvent('pointermove', now);
      }
    },
    letGo: () => held.dispatchEvent('pointerup', now),
  };
}

/** [UI-50] ADR 191: a task row under a finger, lifted and let go without moving: `opens` shows then, and not before. */
export async function liftAndLetGo(target: Locator, opens: Locator): Promise<void> {
  const press = await liftRow(target);
  if (await opens.isVisible()) throw new Error('the menu showed while the row was held: it opens at the lift');
  await press.letGo();
  await opens.waitFor();
}
