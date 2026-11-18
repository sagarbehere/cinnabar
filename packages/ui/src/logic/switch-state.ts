// A switch shows what the app holds, never only where a tap left it (the owner's iPad, 2026-11-18). A checkbox draws its
// own tick when tapped, before the app decides; when the action changes nothing (refused, or failed), the app's value
// stays the same, Vue has nothing to patch, and the tick stayed: Settings → Notifications showed *Notify on this device*
// on after iOS refused, with nothing planned, until the page was drawn again. Every switch built on `Switch.vue` (the
// pin, sync on this device, notifications) reads its change through here.

/**
 * What a tap on a switch asks for, with the switch put back to what the app holds (`shown`), so it moves only when the
 * app's value does.
 */
export function takeSwitchTap(el: { checked: boolean }, shown: boolean): boolean {
  const wanted = el.checked;
  el.checked = shown;
  return wanted;
}
