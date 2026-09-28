import type { Locator, Page } from '@playwright/test';
import { expect, row, test } from './support';

const css = (l: Locator, prop: string) => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const selectedText = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? '');
const pane = (page: Page) => page.getByRole('complementary', { name: 'Task details' });

test.describe('how a selection looks and behaves with the mouse', () => {
  test('[UI-54] a shift-click range is one block, and no text gets selected', async ({ app: page }) => {
    await row(page, 'Evolu spike').click();
    await row(page, 'Relay on sync host with Access bypass').click({ modifiers: ['Shift'] });
    expect(await selectedText(page)).toBe('');
    // Dragging across titles doesn't select text either.
    const a = await row(page, 'Force-quit and reopen').locator('.title').boundingBox();
    const b = await row(page, 'Headless Node client on VPS').locator('.title').boundingBox();
    await page.mouse.move(a!.x + 5, a!.y + 5);
    await page.mouse.down();
    await page.mouse.move(b!.x + 40, b!.y + 5, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    expect(await selectedText(page)).toBe('');

    await row(page, 'Evolu spike').click();
    await row(page, 'Relay on sync host with Access bypass').click({ modifiers: ['Shift'] });
    const first = row(page, 'Evolu spike');
    const middle = row(page, 'iOS persistence test');
    const last = row(page, 'Relay on sync host with Access bypass');
    expect(await css(first, 'border-top-left-radius')).not.toBe('0px');
    expect(await css(first, 'border-bottom-left-radius')).toBe('0px');
    expect(await css(middle, 'border-top-left-radius')).toBe('0px');
    expect(await css(middle, 'border-bottom-left-radius')).toBe('0px');
    expect(await css(last, 'border-top-left-radius')).toBe('0px');
    expect(await css(last, 'border-bottom-left-radius')).not.toBe('0px');
  });

  test('[UI-31] the keyboard cursor outline hides after a click and shows again after a key', async ({ app: page }) => {
    const task = row(page, 'Send invoice');
    await task.click();
    await expect(task).not.toHaveClass(/\bactive\b/);
    await page.keyboard.press('ArrowUp');
    await expect(row(page, 'Pay property tax')).toHaveClass(/\bactive\b/);
  });

  test('[UI-55] a double-click inside a selection opens the pane for all of them; a single click then selects one', async ({ app: page }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await row(page, 'Pay property tax').dblclick();
    await expect(pane(page)).toContainText('2 tasks selected');
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Escape'); // closes the pane
    await row(page, 'Send invoice').click();
    await expect(row(page, 'Pay property tax')).toHaveAttribute('aria-selected', 'false');
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
  });
});
