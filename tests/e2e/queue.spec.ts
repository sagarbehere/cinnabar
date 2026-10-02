// [CMD-47] Keys, clicks and commands take effect in the order they were made (ADR 053).
import { expect, test } from './support';

test('[CMD-47] a key pressed right after switching views from the sidebar acts on the new view', async ({ app: page }) => {
  for (const name of ['Anytime', 'Today', 'Anytime']) { // twice, both ways (pattern J)
    // The click and the key in one task, as a fast typist's events arrive: the key must wait for the
    // switch, whose query hasn't finished yet.
    await page.evaluate((view) => {
      const button = [...document.querySelectorAll<HTMLElement>('[aria-label=Views] button')].find((b) => b.textContent?.trim().startsWith(view));
      button?.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    }, name);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    const selected = page.locator('[role=treeitem][aria-selected=true]');
    await expect(selected).toHaveCount(1);
    // The first row of the new view's list, not a row of the view before it.
    const first = await page.locator('[role=treeitem] .title').first().textContent();
    await expect(selected.locator('.title')).toHaveText(first ?? '');
  }
});
