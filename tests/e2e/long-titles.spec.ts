import type { Page } from '@playwright/test';
import { expect, row, test } from './support';

const LONG = 'Call the electrician about the inverter and ask whether the warranty covers the fan that started rattling after the storm last week';
const ROW_H = 38;

async function rename(page: Page, from: string, to: string) {
  await row(page, from).click();
  await page.keyboard.press('Enter');
  const input = page.getByRole('textbox', { name: 'Title' });
  await expect(input).toBeFocused();
  await input.fill(to);
  await page.keyboard.press('Enter');
  await expect(row(page, to)).toBeVisible();
}

/**
 * Every drawn row starts at or below the end of the one above it. (The list re-measures a row in
 * the frame after it changes size, so this waits briefly for it to settle.)
 */
async function expectNoOverlap(page: Page, name: string) {
  await expect(async () => {
    const boxes = await page.locator('.slot').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()).map((b) => ({ top: b.top, bottom: b.bottom })).sort((a, b) => a.top - b.top));
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]!.top, `${name}: row ${i} starts below row ${i - 1}`).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom - 0.5);
    }
  }).toPass({ timeout: 2000 });
}

test.describe('long titles', () => {
  test('[UI-56] a long title wraps in full, lines up with its first line, and pushes the rows below down', async ({ app: page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await rename(page, 'Call electrician about the inverter', LONG);

    const r = row(page, LONG);
    const title = r.locator('.title');
    await expect(title).toHaveText(LONG);
    const fits = await title.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight);
    expect(fits, 'nothing of the title is cut off').toBe(true);

    const [rowBox, checkBox, chipsBox] = await Promise.all([r.boundingBox(), r.getByRole('checkbox').boundingBox(), r.locator('.chips').boundingBox()]);
    if (!rowBox || !checkBox || !chipsBox) throw new Error('row parts missing');
    expect(rowBox.height, 'the row grew to fit the title').toBeGreaterThan(ROW_H * 1.5);
    const firstLine = rowBox.y + ROW_H / 2;
    expect(Math.abs(checkBox.y + checkBox.height / 2 - firstLine), 'the checkbox lines up with the first line').toBeLessThan(1.5);
    expect(Math.abs(chipsBox.y + chipsBox.height / 2 - firstLine), 'the chips line up with the first line').toBeLessThan(1.5);
    await expectNoOverlap(page, 'wide');

    // A narrower window wraps it onto more lines; the list follows.
    await page.setViewportSize({ width: 760, height: 800 });
    await expect.poll(async () => (await r.boundingBox())?.height ?? 0).toBeGreaterThan(rowBox.height);
    await expectNoOverlap(page, 'narrow');

    // And back to one line (done twice: the list must follow every change, not just the first).
    for (const short of ['Call electrician', 'Call the electrician']) {
      const before = (await page.locator('.row .title').filter({ hasText: /^Call/ }).first().textContent())!.trim();
      await rename(page, before, short);
      await expect.poll(async () => (await row(page, short).boundingBox())?.height).toBe(ROW_H);
      await expectNoOverlap(page, `renamed to "${short}"`);
    }
  });
});
