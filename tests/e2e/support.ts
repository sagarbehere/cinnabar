// Shared helpers for the end-to-end tests.
import { expect, test as base, type Page } from '@playwright/test';

export const APP = '/?seed=fixture&today=2026-09-27';

/**
 * [CMD-06] A page that must be driven by keyboard alone: any trusted mouse or pointer event fails
 * the test.
 */
export const test = base.extend<{ app: Page; keyboardOnly: Page }>({
  app: async ({ page }, use) => {
    await page.goto(APP);
    await expect(page.getByRole('tree')).toBeVisible();
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await use(page);
  },
  keyboardOnly: async ({ page }, use) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __mouse: string[] };
      w.__mouse = [];
      for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'contextmenu', 'wheel']) {
        window.addEventListener(type, (e) => e.isTrusted && w.__mouse.push(type), { capture: true });
      }
    });
    await page.goto(APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await use(page);
    expect(await page.evaluate(() => (window as unknown as { __mouse: string[] }).__mouse), 'the mouse was used').toEqual([]);
  },
});
export { expect };

/** The title of the active (keyboard-focused) row. */
export const activeTitle = (page: Page) =>
  page.evaluate(() => {
    const id = document.querySelector('[role=tree]')?.getAttribute('aria-activedescendant');
    return id ? document.getElementById(id)?.querySelector('.title, .title-input')?.textContent?.trim() : null;
  });

export const row = (page: Page, title: string) => page.getByRole('treeitem').filter({ hasText: title }).first();

/** Waits until a picker is open with its input focused (as a person would see it before typing). */
export async function pickerOpen(page: Page, name?: string) {
  await expect(page.getByRole('combobox', name ? { name } : {})).toBeFocused();
}
