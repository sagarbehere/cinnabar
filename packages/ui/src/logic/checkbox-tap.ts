// A checkbox shows what the app holds, never only where a tap left it (the owner's iPad, 2026-11-18). A checkbox draws
// its own tick (and clears its mixed state) when tapped, before the app decides; when the action changes nothing
// (refused, or failed), the app's value stays the same, Vue has nothing to patch, and the tick stayed: Settings →
// Notifications showed *Notify on this device* on after iOS refused, with nothing planned, until the page was drawn
// again. Every checkbox of the UI reads its tap through here (`checkbox-tap.test.ts` holds them to it): `Switch.vue`'s
// (the pin, sync on this device, notifications, a property's P, the view editor's pin), Settings' chip and inheritance
// boxes, the property editor's yes/no, the view layout's boxes. A box moves when the app's value does: for a command,
// once its write is read back.

/** What a tap on a checkbox asks for, with the box put back to what the app holds, mixed included. */
export function takeCheckboxTap(
  el: { checked: boolean; indeterminate: boolean },
  shown: boolean,
  mixed = false,
): boolean {
  const wanted = el.checked;
  el.checked = shown;
  el.indeterminate = mixed;
  return wanted;
}
