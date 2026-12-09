import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { row, taskPane } from './support/rows';
import { within } from './support/timing';

const LONG =
  'Call the electrician about the inverter and ask whether the warranty covers the fan that started rattling after the storm on the hill';
// (Not ending in a date phrase: [CMD-44] reads words typed in the row editor, and "last week" is a do date.)
const ROW_H = 43; // [UI-118] a row's height at the default text size

async function rename(page: Page, from: string, to: string) {
  await row(page, from).click();
  await page.keyboard.press('Enter');
  const input = page.getByRole('tree').getByRole('combobox', { name: 'Title' });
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
      els
        .map((el) => el.getBoundingClientRect())
        .map((b) => ({ top: b.top, bottom: b.bottom }))
        .sort((a, b) => a.top - b.top),
    );
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]!.top, `${name}: row ${i} starts below row ${i - 1}`).toBeGreaterThanOrEqual(
        boxes[i - 1]!.bottom - 0.5,
      );
    }
  }).toPass(within(2000));
}

test.describe('long titles', () => {
  test('[UI-56] with the pane open, titles keep a readable width; in a narrow list the chips move under the title', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 760 });
    await row(page, 'Call electrician about the inverter').dblclick(); // the detail pane narrows the list
    await expect(taskPane(page)).toBeVisible();
    for (const [width, narrow] of [
      [1440, false],
      [1300, false],
      [1100, true],
    ] as const) {
      await page.setViewportSize({ width, height: 760 });
      await expect(async () => {
        const listWidth = await page.getByRole('tree').evaluate((t) => t.clientWidth);
        expect(listWidth < 560, `${width}px window: the list (${listWidth}px) is ${narrow ? 'narrow' : 'wide'}`).toBe(
          narrow,
        );
        const squeezed = await page.locator('.row').evaluateAll((rows) =>
          rows.flatMap((r) => {
            const title = r.querySelector<HTMLElement>('.title');
            if (!title) return [];
            const box = title.getBoundingClientRect();
            const wraps = box.height > parseFloat(getComputedStyle(title).lineHeight) * 1.5 + 17;
            const body = r.querySelector<HTMLElement>('.body')!.clientWidth;
            const floor = Math.min(parseFloat(getComputedStyle(r).fontSize) * 10, body / 2) - 1;
            return wraps && box.width < floor ? [`${title.textContent} (${Math.round(box.width)}px)`] : [];
          }),
        );
        expect(squeezed, `${width}px window: titles squeezed below 10 characters`).toEqual([]);
        for (const task of ['Raw SQL WHERE through Kysely', 'Send invoice', 'Evolu spike']) {
          const r = row(page, task);
          const [title, chips] = await Promise.all([
            r.locator('.title').boundingBox(),
            r.locator(narrow ? '.chips' : '.trail').boundingBox(), // under the title, or all of a row's chips beside it
          ]);
          if (!title || !chips) throw new Error(`${task}: row parts missing`);
          if (narrow) {
            expect(chips.y, `${width}px: ${task}'s chips are under its title`).toBeGreaterThanOrEqual(
              title.y + title.height - 8,
            );
            expect(
              Math.abs(chips.x - title.x),
              `${width}px: ${task}'s chips start where its title starts`,
            ).toBeLessThan(1);
          } else {
            expect(title.x + title.width, `${width}px: ${task}'s chips are right of its title`).toBeLessThanOrEqual(
              chips.x + 0.5,
            );
          }
        }
      }).toPass(within(2000));
      await expectNoOverlap(page, `${width}px window with the pane open`);
    }
  });

  test('[UI-56] a long title wraps in full, lines up with its first line, and pushes the rows below down', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await rename(page, 'Call electrician about the inverter', LONG);

    const r = row(page, LONG);
    const title = r.locator('.title');
    await expect(title).toHaveText(LONG);
    const fits = await title.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight);
    expect(fits, 'nothing of the title is cut off').toBe(true);

    const [rowBox, checkBox, chipsBox] = await Promise.all([
      r.boundingBox(),
      r.getByRole('checkbox').boundingBox(),
      r.locator('.trail').boundingBox(), // all of the row's chips
    ]);
    if (!rowBox || !checkBox || !chipsBox) throw new Error('row parts missing');
    expect(rowBox.height, 'the row grew to fit the title').toBeGreaterThan(ROW_H * 1.5);
    const firstLine = rowBox.y + ROW_H / 2;
    expect(
      Math.abs(checkBox.y + checkBox.height / 2 - firstLine),
      'the checkbox lines up with the first line',
    ).toBeLessThan(1.5);
    expect(
      Math.abs(chipsBox.y + chipsBox.height / 2 - firstLine),
      'the chips line up with the first line',
    ).toBeLessThan(1.5);
    await expectNoOverlap(page, 'wide');

    // A narrower window (a narrow list: chips move under the title) makes the row taller; the list follows.
    await page.setViewportSize({ width: 760, height: 800 });
    await expect.poll(async () => (await r.boundingBox())?.height ?? 0).toBeGreaterThan(rowBox.height);
    await expectNoOverlap(page, 'narrow');

    // And back to one line in a wide list (done twice: the list must follow every change, not just the first).
    await page.setViewportSize({ width: 1000, height: 800 });
    for (const short of ['Call electrician', 'Call the electrician']) {
      const before = (await page.locator('.row .title').filter({ hasText: /^Call/ }).first().textContent())!.trim();
      await rename(page, before, short);
      await expect.poll(async () => (await row(page, short).boundingBox())?.height).toBe(ROW_H);
      await expectNoOverlap(page, `renamed to "${short}"`);
    }
  });
});

// [UI-68] [UI-05] [DATA-68] a task's title in its pane is one line: a paste with line breaks and a tab is flattened as it
// arrives, so the field shows what is stored.
test('[UI-68] [UI-05] [DATA-68] a line break or tab pasted into the pane’s title becomes a space as it arrives, and is stored so', async ({
  app: page,
}) => {
  await row(page, 'Send invoice').click();
  await page.keyboard.press('Space');
  const title = taskPane(page).getByRole('textbox', { name: 'Title' });
  await title.click();
  await title.evaluate((el: HTMLTextAreaElement) => {
    el.value = 'Send invoice\r\n\r\nto Acme\tby Friday';
    el.dispatchEvent(new Event('input', { bubbles: true })); // a paste's input event
  });
  await expect(title).toHaveValue('Send invoice to Acme by Friday');
  await page.keyboard.press('Enter'); // [UI-05] the title is one line: Enter saves it
  await expect(row(page, 'Send invoice to Acme by Friday')).toBeVisible();
});
