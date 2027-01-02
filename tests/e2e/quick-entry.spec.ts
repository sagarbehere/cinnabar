// Quick entry in the entry row (ADR 039): fields typed with the title.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { storedTask } from './support/device';
import { entryOpen, entryRow } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';

const summary = (page: Page) => page.locator('.qe-summary');
const tints = (page: Page) => page.locator('.qe-tint');
const list = (page: Page) => page.getByRole('listbox');

async function newTask(page: Page) {
  await page.keyboard.press(`${mod}+N`);
  return entryOpen(page);
}

test('[CMD-36] [UI-68] recognised parts are tinted, the line under the row says what Enter creates, and Enter creates it', async ({
  app: page,
}) => {
  await newTask(page);
  await page.keyboard.type('Call mum about the insurance #calls tomorrow due fri');
  await expect(tints(page)).toHaveText(['#calls', 'tomorrow', 'due fri']);
  await expect(summary(page)).toHaveText(
    'Creates “Call mum about the insurance” · Do Mon 28 Sep · Due Fri 2 Oct · #calls',
  );
  await page.keyboard.press('Enter');
  await expect(row(page, 'Call mum about the insurance')).toBeVisible();
  await expect
    .poll(() => storedTask(page, 'Call mum about the insurance'))
    .toMatchObject({ do: '2026-09-28', due: '2026-10-02', tags: ['calls'] });
});

test('[CMD-38] [CMD-39] words at the end, as dictated, set properties; the full stop is ignored', async ({
  app: page,
}) => {
  await newTask(page);
  await page.keyboard.type('Fix the gutter estimate 1 hour priority P1 tag home deadline October 15.');
  await expect(tints(page)).toHaveText(['estimate 1 hour', 'priority P1', 'tag home', 'deadline October 15']);
  await expect(summary(page)).toHaveText(
    'Creates “Fix the gutter” · Deadline Thu 15 Oct · #home · Priority P1 · Estimate 1h',
  );
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await storedTask(page, 'Fix the gutter'))?.tags).toEqual(['home']);
  const t = await storedTask(page, 'Fix the gutter');
  expect(t).toMatchObject({ deadline: '2026-10-15', props: { estimate: 60 } });
  expect(t?.props).toHaveProperty('priority');
});

test('[CMD-38] [CMD-42] a date typed first stays tinted as the title follows, and wins over the day Today gives (ADR 268)', async ({
  app: page,
}) => {
  await newTask(page);
  await page.keyboard.type('tomorrow, buy oat milk');
  await expect(tints(page)).toHaveText(['tomorrow']);
  await expect(summary(page)).toHaveText('Creates “buy oat milk” · Do Mon 28 Sep');
  await page.keyboard.press('Enter');
  await expect.poll(() => storedTask(page, 'buy oat milk')).toMatchObject({ do: '2026-09-28' });
});

test('[CMD-38] [UI-98] a time right after a date is its time: tinted with it, shown in the line, and kept', async ({
  app: page,
}) => {
  await newTask(page);
  await page.keyboard.type('Call the bank tomorrow 5pm due fri 9:30am');
  await expect(tints(page)).toHaveText(['tomorrow 5pm', 'due fri 9:30am']);
  await expect(summary(page)).toHaveText('Creates “Call the bank” · Do Mon 28 Sep 17:00 · Due Fri 2 Oct 09:30');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await storedTask(page, 'Call the bank'))?.times)
    .toEqual({ do: '17:00', due: '09:30', deadline: null });
  expect(await storedTask(page, 'Call the bank')).toMatchObject({ do: '2026-09-28', due: '2026-10-02' });
});

test('[CMD-36] with nothing left for the title, Enter creates nothing and the line says so', async ({ app: page }) => {
  const input = await newTask(page);
  await page.keyboard.type('#calls tomorrow');
  await expect(summary(page)).toContainText('Needs a title');
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('#calls tomorrow');
});

test('[CMD-41] Backspace right after a part was recognised keeps it as text; so does clicking its tint', async ({
  app: page,
}) => {
  const input = await newTask(page);
  await page.keyboard.type('Pay rent for May');
  await expect(tints(page)).toHaveText(['May']);
  await page.keyboard.press('Backspace');
  await expect(input).toHaveValue('Pay rent for May'); // nothing deleted
  await expect(tints(page)).toHaveCount(0);
  await expect(summary(page)).toHaveText('Creates “Pay rent for May” · “May” kept as text');
  await page.keyboard.press('Backspace'); // the second one deletes
  await expect(input).toHaveValue('Pay rent for Ma');
  await page.keyboard.type('y');
  await expect(tints(page)).toHaveText(['May']); // the words changed: read again

  await page.keyboard.type(' tomorrow');
  await expect(tints(page)).toHaveText(['tomorrow']); // two dates: the rightmost counts
  // The tints are drawn behind the input, so click the input where the tint is.
  const box = await tints(page).first().boundingBox();
  if (!box) throw new Error('no tint');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tints(page)).toHaveCount(0); // kept as text, it stops the reading: "May" is title text too
  await expect(summary(page)).toHaveText('Creates “Pay rent for May tomorrow” · “tomorrow” kept as text');
});

test('[CMD-43] "/" opens the field menu, then the value list; the list takes Enter, Tab, arrows and Esc', async ({
  app: page,
}) => {
  const input = await newTask(page);
  await page.keyboard.type('Fix the gutter /');
  await expect(list(page).getByRole('option')).toHaveText([
    'Do datedate',
    'Due datedate',
    'Deadlinedate',
    'Tagstags',
    'Inboxyes',
    'Somedayyes',
    'Repeatsrepeat', // [CMD-60]
    'Priorityselect',
    'Energyselect',
    'Estimateduration',
    'Contextmulti-select',
    'Waiting ontext', // the first 12
  ]);
  await expect(list(page)).toContainText('Your properties');
  await page.keyboard.type('pr');
  await expect(list(page).getByRole('option')).toHaveText(['Priorityselect']);
  await page.keyboard.press('Tab'); // chooses; doesn't indent
  await expect(input).toHaveValue('Fix the gutter /Priority ');
  await expect(list(page).getByRole('option')).toHaveText(['P1', 'P2', 'P3', 'P4']);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(`[id="${await input.getAttribute('aria-activedescendant')}"]`)).toHaveText('P2'); // the box names the highlighted option
  await page.keyboard.press('Enter'); // chooses; doesn't create
  await expect(input).toHaveValue('Fix the gutter /Priority P2 ');
  await expect(list(page)).toHaveCount(0);
  await expect(tints(page)).toHaveText(['/Priority P2']);
  await page.keyboard.type('#');
  await expect(list(page)).toBeVisible();
  await page.keyboard.press('Escape'); // closes the list only
  await expect(list(page)).toHaveCount(0);
  await expect(input).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => Object.keys((await storedTask(page, 'Fix the gutter'))?.props ?? {}))
    .toEqual(['priority']);
  await expect(entryRow(page)).toHaveCount(0);
  await expect(row(page, 'Fix the gutter')).toHaveAttribute('aria-level', '1'); // Tab didn't indent
});

test("[CMD-43] the pointer over an option the list's edge cuts makes it the one Enter takes, scrolling nothing (B-89's class)", async ({
  app: page,
}) => {
  await newTask(page);
  await page.keyboard.type('Fix the gutter /');
  const options = list(page).getByRole('option');
  await expect(options).toHaveCount(12);
  // The first option below the list's bottom edge, scrolled to be half cut by it.
  const cut = await list(page).evaluate((el) => {
    const bottom = el.getBoundingClientRect().bottom;
    // the first whose middle is below the edge, so scrolling it to be half cut always scrolls, whatever a row's height
    const o = [...el.querySelectorAll('[role=option]')].find((r) => {
      const b = r.getBoundingClientRect();
      return b.top + b.height / 2 > bottom;
    })!;
    const b = o.getBoundingClientRect();
    el.scrollTop += b.top + b.height / 2 - bottom;
    return { name: o.textContent!.trim(), y: bottom - 3, x: b.x + 20 };
  });
  await expect.poll(() => list(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const scrolled = () => list(page).evaluate((el) => el.scrollTop);
  const before = await scrolled();
  await page.mouse.move(cut!.x, cut!.y - 1);
  await page.mouse.move(cut!.x, cut!.y);
  await expect(options.filter({ hasText: cut!.name })).toHaveAttribute('aria-selected', 'true');
  expect(await scrolled()).toBe(before);
});

test('[CMD-43] "#" completes existing tags; picking one keeps the entry open', async ({ app: page }) => {
  const input = await newTask(page);
  await page.keyboard.type('Ring the plumber #ca');
  await expect(list(page).getByRole('option').first()).toHaveText('#calls');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('Ring the plumber #calls ');
  await expect(input).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await storedTask(page, 'Ring the plumber'))?.tags).toEqual(['calls']);
});

test('[UI-68] the list opens under the word being completed, or above the row when there is more room there', async ({
  app: page,
}) => {
  const box = async (l: ReturnType<Page['locator']>) => {
    const b = await l.boundingBox();
    if (!b) throw new Error('not drawn');
    return b;
  };
  const open = async () => {
    const input = await newTask(page);
    await page.keyboard.type('Fix the gutter /');
    await expect(list(page)).toBeVisible();
    return { row: await box(input), shown: await box(list(page)), word: await box(page.locator('.qe-anchor')) };
  };
  const end = async () => {
    await page.keyboard.press('Escape'); // the list
    await page.keyboard.press('Escape'); // the entry row
    await expect(entryRow(page)).toHaveCount(0);
  };
  // The new row sits low in the window: too little room under it for the list, more above
  const low = await open();
  const windowHeight = page.viewportSize()?.height;
  if (!windowHeight) throw new Error('no viewport');
  expect(windowHeight - (low.row.y + low.row.height)).toBeLessThan(low.shown.height);
  expect(low.shown.y + low.shown.height).toBeCloseTo(low.row.y - 4, 0); // its foot 4px above the row
  expect(low.shown.x).toBeCloseTo(low.word.x, 0); // at the word
  await end();
  // A taller window: room under the row
  await page.setViewportSize({ width: 1440, height: Math.round(low.row.y + low.row.height + 400) });
  const high = await open();
  expect(high.row.y).toBeCloseTo(low.row.y, 0);
  expect(high.shown.y).toBeCloseTo(high.row.y + high.row.height + 4, 0); // 4px under the row
  expect(high.shown.x).toBeCloseTo(high.word.x, 0);
});

test('[UI-68] with the caret near the window’s right edge, the list stays 8px inside it', async ({ app: page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await newTask(page);
  await page.keyboard.type('A title long enough to bring the caret near the right edge of the row /');
  await expect(list(page)).toBeVisible();
  const caret = (await page.locator('.qe-anchor').boundingBox())!;
  const placed = (await list(page).boundingBox())!;
  expect(caret.x + placed.width).toBeGreaterThan(700); // at the caret it would cross the edge
  expect(700 - (placed.x + placed.width)).toBeCloseTo(8, 0); // so it moves left, 8px inside (`--overlay-edge`)
});

test('[CMD-42] [UI-42] a typed date wins over Today’s rule, and the task is marked with where it went', async ({
  app: page,
}) => {
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await newTask(page);
  await page.keyboard.type('Book the car service next fri');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Book the car service')).toContainText('→ Upcoming · Fri 2 Oct');
  await expect.poll(async () => (await storedTask(page, 'Book the car service'))?.do).toBe('2026-10-02');
});

test('[CMD-36] typed fast, Enter straight after the text creates the task with its fields', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+N`);
  await page.keyboard.type('Water the plants tomorrow');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Feed the cat someday');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await storedTask(page, 'Water the plants'))?.do).toBe('2026-09-28');
  await expect.poll(async () => (await storedTask(page, 'Feed the cat'))?.someday).toBe(true); // decoded (ADR 071)
});

// [UI-68] B-111 (review F1 of 733c9e6): the entry row wraps a long title on the desktop too, its hint beside it, up to
// four lines, then scrolls; Shift+Enter and Enter make the task as on one line.
test('[UI-68] [CMD-27] a long title wraps in the entry row, up to four lines, then scrolls; Shift+Enter and Enter make it', async ({
  app: page,
}) => {
  const field = await newTask(page);
  const oneLine = (await field.boundingBox())!.height;
  const words =
    'Plan the quarterly offsite with the whole team in Lisbon and book the venue, the flights, the hotel rooms and a long dinner for everyone by the river'; // longer than the row is wide
  await page.keyboard.type(words);
  const twoLines = (await field.boundingBox())!.height;
  expect(twoLines).toBeGreaterThan(oneLine * 1.5);
  expect(await field.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator('.entry-hint')).toBeVisible(); // the keys' hint stays beside it
  await page.keyboard.type(` ${words} ${words} ${words}`);
  const capped = (await field.boundingBox())!.height;
  expect(capped).toBeLessThan(oneLine * 5); // four lines at most
  expect(await field.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true); // the rest scrolls
  await page.keyboard.press('Shift+Enter');
  await expect(row(page, 'Plan the quarterly offsite')).toBeVisible();
  await expect(field).toHaveValue('');
  expect((await field.boundingBox())!.height).toBeCloseTo(oneLine, 0); // back to one line
  await page.keyboard.type(words);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('treeitem').filter({ hasText: 'Plan the quarterly offsite' })).toHaveCount(2); // row() is the first match
});
