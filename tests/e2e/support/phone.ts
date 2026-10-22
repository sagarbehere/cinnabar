// ADR 174: the phone project runs only the tests whose title carries `@phone`; the desktop projects skip them.
import type { Page } from '@playwright/test';

export const PHONE_TITLE = /@phone\b/;

/** What a finger presses: the controls [UI-32] holds to `--hit-min`. */
const PRESSED = 'button, a[href], input, select, textarea, [role=button], [role=checkbox], [role=switch], [role=tab], [role=menuitem], [role=option], [role=treeitem]';

/**
 * [UI-32] The controls on screen whose press area is smaller than `--hit-min` square, each named by its label or text.
 * A press area counts as the browser hits it: a square of that size centred on the control must reach it at each
 * edge's middle, so padding or a pseudo-element that widens the press counts, as on the device.
 */
export function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hit-min'));
    if (!(min > 0)) throw new Error('--hit-min isn’t defined: the tokens aren’t loaded');
    const half = min / 2 - 0.5;
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue; // not drawn
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const reaches = [[x - half, y], [x + half, y], [x, y - half], [x, y + half]].every(([px, py]) => {
        const hit = document.elementFromPoint(px!, py!);
        return hit !== null && (hit === el || el.contains(hit));
      });
      if (!reaches) small.push(el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? el.tagName);
    }
    return small;
  }, PRESSED);
}
