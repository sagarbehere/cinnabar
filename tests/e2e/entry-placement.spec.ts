// [CMD-29] The entry row sits where its task will appear: after Enter, the new task is exactly where
// the row was, and nothing else moves.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ENTRY_ROW_NAME, enterTasks, entryOpen } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';
import { screenTitle, viewEditor, editViewByMenu } from './support/landmarks';
import { queueIdle } from './support/queue';

const ENTRY = '[entry]';
/** The longest the order is recorded from Enter on: a flicker comes in the first frames, the settled list after them. */
const WATCH_MS = 1500;
/** It stops sooner once the app's queue is idle and the order has held, with the task drawn, for this many frames after. */
const STEADY_FRAMES = 20;

/** The page's own reader of the list as drawn, which `drawn` puts there, so a script watching each frame can call it too. */
type DrawnOrder = { __drawnOrder: () => string[] };

/** The list as drawn, top to bottom: task titles, and ENTRY for the entry row. */
async function drawn(page: Page): Promise<string[]> {
  await page.evaluate(
    ({ entry, input }) => {
      (window as unknown as DrawnOrder).__drawnOrder = () =>
        [...document.querySelectorAll('[role=tree] .slot')]
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
          .map((el) =>
            [...el.querySelectorAll('[role=combobox]')].some((c) =>
              new RegExp(input).test(c.getAttribute('aria-label') ?? ''),
            )
              ? entry
              : (el.querySelector('.title')?.textContent?.trim() ?? ''),
          );
    },
    { entry: ENTRY, input: ENTRY_ROW_NAME },
  );
  return page.evaluate(() => (window as unknown as DrawnOrder).__drawnOrder());
}

/**
 * Types a title and presses Enter; checks the task appears exactly where the entry row was (or, in a
 * level sorted newest first, that the row stays put and the task appears right below it).
 */
async function enterInPlace(page: Page, title: string, { rowStays = false } = {}) {
  const before = await drawn(page);
  await page.keyboard.type(title);
  // Record the order on every frame from Enter on, to catch a flicker, not only the end state.
  await page.evaluate(
    ({ entry, t, ms, frames }) => {
      const w = window as unknown as DrawnOrder & { __frames: number[]; __watching: boolean; __idle: boolean };
      w.__frames = [];
      w.__watching = true;
      w.__idle = false;
      const t0 = performance.now();
      let last = '';
      let steady = 0;
      const tick = () => {
        const order = w.__drawnOrder(); // put there by `drawn` just before
        if (order.includes(t) && order.includes(entry)) w.__frames.push(order.indexOf(t) - order.indexOf(entry));
        const key = order.join('|');
        steady = w.__idle && order.includes(t) && key === last ? steady + 1 : 0;
        last = key;
        if (steady < frames && performance.now() - t0 < ms) requestAnimationFrame(tick);
        else w.__watching = false;
      };
      requestAnimationFrame(tick);
    },
    { entry: ENTRY, t: title, ms: WATCH_MS, frames: STEADY_FRAMES },
  );
  await page.keyboard.press('Shift+Enter'); // add it and keep adding (ADR 026)
  await expect(row(page, title)).toBeVisible();
  await entryOpen(page);
  await queueIdle(page); // every write and refresh Enter started has run: a later reorder would come before this
  await page.evaluate(() => void ((window as unknown as { __idle: boolean }).__idle = true));
  await page.waitForFunction(() => !(window as unknown as { __watching: boolean }).__watching);
  const frames = await page.evaluate(() => (window as unknown as { __frames: number[] }).__frames);
  // Manual levels: the task is always drawn above the entry row; sorted-first levels: always below.
  expect(
    frames.every((d) => (rowStays ? d > 0 : d < 0)),
    `no frame draws "${title}" on the wrong side of the entry row`,
  ).toBe(true);
  const after = await drawn(page);
  const at = before.indexOf(ENTRY);
  if (rowStays) {
    expect(after[at], 'the entry row stays put').toBe(ENTRY);
    expect(after[at + 1], `"${title}" appears right below it`).toBe(title);
  } else expect(after[at], `"${title}" appears where the entry row was`).toBe(title);
  expect(
    after.filter((x) => x !== title && x !== ENTRY),
    'nothing else moved',
  ).toEqual(before.filter((x) => x !== ENTRY));
  return after;
}

test.describe('where the entry row goes', () => {
  test('[CMD-29] [CMD-19] ⇧N in a hand-ordered view: directly below the parent, then in typed order', async ({
    app: page,
  }) => {
    await row(page, 'Evolu spike').click();
    await page.keyboard.press('Shift+N');
    await entryOpen(page);
    const start = await drawn(page);
    expect(start[start.indexOf('Evolu spike') + 1]).toBe(ENTRY); // directly below the parent
    await enterInPlace(page, 'Pick a sync library');
    const after = await enterInPlace(page, 'Write the ADR');
    const i = after.indexOf('Evolu spike');
    expect(after.slice(i + 1, i + 4)).toEqual(['Pick a sync library', 'Write the ADR', ENTRY]);
  });

  test('[CMD-29] [VIEW-11] the Inbox: subtasks in typed order, no jumping ("Sort subtasks too" is off)', async ({
    app: page,
  }) => {
    await page.keyboard.press(`${mod}+1`);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await row(page, 'Buy printer paper').click();
    await page.keyboard.press('Shift+N');
    await entryOpen(page);
    await enterInPlace(page, 'Check the size');
    const after = await enterInPlace(page, 'Order two reams');
    const i = after.indexOf('Buy printer paper');
    expect(after.slice(i + 1, i + 4)).toEqual(['Check the size', 'Order two reams', ENTRY]);
  });

  test('[CMD-29] [CMD-19] ⇧N again on a parent that already has subtasks: the new one stays first', async ({
    app: page,
  }) => {
    // The owner's case: subtasks made in the app get keys from "a0", and a task inserted before
    // "a0" gets "Zz…", which a case-blind comparison used to draw last.
    await page.keyboard.press(`${mod}+1`);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await row(page, 'Buy printer paper').click();
    await enterTasks(page, ['One', 'Two', 'Three'], 'Shift+N');
    await page.keyboard.press('Shift+N');
    await entryOpen(page);
    const after = await enterInPlace(page, 'Zero');
    const i = after.indexOf('Buy printer paper');
    expect(after.slice(i + 1, i + 6)).toEqual(['Zero', ENTRY, 'One', 'Two', 'Three']);
  });

  test('[CMD-29] [VIEW-11] with subtasks sorted newest first, the row stays at the top and each task appears there', async ({
    app: page,
  }) => {
    await page.keyboard.press(`${mod}+1`);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    const subtasks = editor.getByRole('checkbox', { name: 'Sort subtasks too' });
    await expect(subtasks).not.toBeChecked(); // off for the Inbox
    await subtasks.check();
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();

    await row(page, 'Buy printer paper').click();
    await page.keyboard.press('Shift+N');
    await entryOpen(page);
    await enterInPlace(page, 'Check the size', { rowStays: true });
    const after = await enterInPlace(page, 'Order two reams', { rowStays: true });
    const i = after.indexOf('Buy printer paper');
    expect(after.slice(i + 1, i + 4)).toEqual([ENTRY, 'Order two reams', 'Check the size']); // newest first, as sorted
  });
});
