// Editing a task in its row (ADR 040): a second click or Enter, quick entry, and the task's own
// fields as tints after the title.
import type { Page } from '@playwright/test';
import { expect, row, syncedChange, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
/** Longer than the wait for a second click ([UI-55], [UI-69]). */
const PAST_WAIT = 700;

/** A task's stored fields, by title. */
async function stored(page: Page, title: string) {
  return page.evaluate(async (t) => {
    type Storage = { query(q: unknown): Promise<Record<string, unknown>[]> };
    const storage = (window as unknown as { __todos: { context(): { core: { storage: Storage } } } }).__todos.context().core.storage;
    const [task] = await storage.query({ sql: 'SELECT id, title, do_date, due_date, deadline, someday FROM task WHERE title = ? AND isDeleted IS NOT 1', params: [t] });
    if (!task) return null;
    const tags = await storage.query({ sql: 'SELECT tag FROM task_tag WHERE task_id = ? AND isDeleted IS NOT 1 ORDER BY tag', params: [task.id] });
    const props = await storage.query({
      sql: 'SELECT p.key AS key, tp.value AS value FROM task_prop tp JOIN property_def p ON p.id = tp.property_id WHERE tp.task_id = ? AND tp.isDeleted IS NOT 1 AND tp.value IS NOT NULL ORDER BY p.key', params: [task.id],
    });
    return { do: task.do_date, due: task.due_date, deadline: task.deadline, tags: tags.map((r) => r.tag), props: Object.fromEntries(props.map((r) => [r.key, JSON.parse(String(r.value))])) };
  }, title);
}

const editor = (page: Page) => page.getByRole('tree').getByRole('combobox', { name: 'Title' });
const own = (page: Page) => page.locator('.qe-own-tint');
const summary = (page: Page) => page.locator('.qe-summary');
const title = (page: Page, t: string) => row(page, t).locator('.title');

/** Selects the task with a click, then opens its row editor with Enter. */
async function editWithEnter(page: Page, t: string) {
  await title(page, t).click();
  await page.keyboard.press('Enter');
  await expect(editor(page)).toBeFocused();
}

test.describe('opening the row editor', () => {
  test('[UI-69] a second click on the selected task’s title opens it, with the title selected', async ({ app: page }) => {
    await title(page, 'Send invoice').click(); // selects
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0); // the click that selects doesn't open it
    await title(page, 'Send invoice').click();
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveValue('Send invoice');
    expect(await editor(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 'Send invoice'.length]);
    await page.keyboard.type('Send the invoice'); // typing replaces the title
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send the invoice')).toBeVisible();
  });

  test('[UI-69] a double-click on the selected task opens the pane, not the editor', async ({ app: page }) => {
    await title(page, 'Send invoice').click();
    await page.waitForTimeout(PAST_WAIT);
    await title(page, 'Send invoice').dblclick();
    await expect(page.getByLabel('Task details')).toBeVisible();
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);
  });

  test('[UI-69] the checkbox, the chevron, a ⇧-click, a drag and a key in the wait don’t open it', async ({ app: page }) => {
    const invoice = row(page, 'Send invoice');
    await title(page, 'Send invoice').click();
    await page.waitForTimeout(PAST_WAIT);
    await invoice.getByRole('checkbox').click(); // completes it
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);
    await page.keyboard.press(`${mod}+z`);

    await title(page, 'Evolu spike').click();
    await page.waitForTimeout(PAST_WAIT);
    await row(page, 'Evolu spike').getByRole('button', { name: 'Collapse' }).click();
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);

    await title(page, 'Pay property tax').click();
    await page.waitForTimeout(PAST_WAIT);
    await title(page, 'Pay property tax').click({ modifiers: ['Shift'] });
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);

    // A drag that starts on the selected task's title (it's still the one selected).
    const box = (await title(page, 'Pay property tax').boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 10, box.y + box.height / 2 + 30, { steps: 5 });
    await page.keyboard.press('Escape'); // cancel the drag
    await page.mouse.up();
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);

    // A key pressed during the wait: the click was only a click.
    await title(page, 'Pay property tax').click();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);
  });

  test('[UI-69] [UI-55] with several selected, a click selects just that one and doesn’t open the editor', async ({ app: page }) => {
    await title(page, 'Pay property tax').click();
    await title(page, 'Send invoice').click({ modifiers: [mod] });
    await expect(page.getByRole('treeitem', { selected: true })).toHaveCount(2);
    await title(page, 'Send invoice').click();
    await expect(page.getByRole('treeitem', { selected: true })).toHaveCount(1);
    await page.waitForTimeout(PAST_WAIT);
    await expect(editor(page)).toHaveCount(0);
  });
});

test.describe('the task’s own fields as tints', () => {
  test('[UI-70] its own fields follow the title in order; inherited values and the chips aren’t shown', async ({ app: page }) => {
    await editWithEnter(page, 'Raw SQL WHERE through Kysely'); // its deadline comes from Evolu spike
    await expect(own(page)).toHaveText(['#spike', '#sync', 'Sun 27 Sep', 'priority P1', 'energy high', 'estimate 1h', 'context Laptop']);
    await expect(row(page, 'Raw SQL').locator('.chips')).toHaveCount(0);
    await expect(summary(page)).toHaveCount(0); // nothing changed yet
    // The tints come after the text.
    const text = (await page.locator('.qe-box').boundingBox())!;
    expect((await own(page).first().boundingBox())!.x).toBeGreaterThanOrEqual(text.x + text.width - 1);
  });

  test('[UI-70] [CMD-44] → reaches the tints, ⌫ removes one, Enter clears that field; one Undo brings it back', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await expect(own(page)).toHaveText(['#admin', 'Sun 27 Sep', 'due Wed 30 Sep']);
    await page.keyboard.press('ArrowRight'); // the title's selection collapses to its end
    await page.keyboard.press('ArrowRight'); // #admin
    await expect(own(page).nth(0)).toHaveClass(/\bon\b/);
    await page.keyboard.press('ArrowRight'); // Sun 27 Sep
    await page.keyboard.press('ArrowRight'); // due Wed 30 Sep
    await page.keyboard.press('ArrowRight'); // stays on the last
    await expect(own(page).nth(2)).toHaveClass(/\bon\b/);
    await page.keyboard.press('Backspace');
    await expect(own(page)).toHaveText(['#admin', 'Sun 27 Sep']);
    await expect(own(page).nth(1)).toHaveClass(/\bon\b/);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Delete'); // #admin
    await expect(own(page)).toHaveText(['Sun 27 Sep']);
    await expect(summary(page)).toHaveText('Saves “Pay property tax” · Do Sun 27 Sep');
    await page.keyboard.press('Enter');
    await expect(editor(page)).toHaveCount(0);
    await expect.poll(() => stored(page, 'Pay property tax')).toMatchObject({ do: '2026-09-27', due: null, tags: [] });
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => stored(page, 'Pay property tax')).toMatchObject({ do: '2026-09-27', due: '2026-09-30', tags: ['admin'] });
  });

  test('[UI-70] typing a key while a tint is highlighted goes back to the end of the text', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
    await page.keyboard.press('ArrowRight');
    await expect(own(page).nth(0)).toHaveClass(/\bon\b/);
    await page.keyboard.type(' now');
    await expect(editor(page)).toHaveValue('Pay property tax now');
    await expect(page.locator('.qe-own-tint.on')).toHaveCount(0);
    // Delete at the end of the text removes the first tint.
    await page.keyboard.press('Delete');
    await expect(own(page)).toHaveText(['Sun 27 Sep', 'due Wed 30 Sep']);
  });

  test('[UI-70] clicking a tint types /field at the end; the date list picks a new date', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await own(page).filter({ hasText: 'due Wed 30 Sep' }).click();
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveValue('Pay property tax /Due date ');
    const list = page.getByRole('listbox');
    await expect(list.getByRole('option')).toHaveText(['TodaySun 27 Sep', 'TomorrowMon 28 Sep', 'TueTue 29 Sep', 'WedWed 30 Sep', 'ThuThu 1 Oct', 'FriFri 2 Oct', 'SatSat 3 Oct', 'Next weekMon 28 Sep']); // as the date pickers' Next week (from a Sunday)
    await expect(list.getByRole('option')).toHaveCount(8);
    await page.keyboard.type('fr');
    await expect(list.getByRole('option')).toHaveText(['FriFri 2 Oct']);
    await page.keyboard.press('Enter');
    await expect(editor(page)).toHaveValue('Pay property tax /Due date fri ');
    await expect(summary(page)).toHaveText('Saves “Pay property tax” · Do Sun 27 Sep · Due Fri 2 Oct · #admin');
    await page.keyboard.press('Enter');
    await expect.poll(() => stored(page, 'Pay property tax')).toMatchObject({ do: '2026-09-27', due: '2026-10-02', tags: ['admin'] });
  });
});

test.describe('saving and cancelling', () => {
  test('[CMD-44] a typed value replaces the field (its tint is struck through), a typed tag is added, as one undo step', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
    await page.keyboard.type(' #money tomorrow');
    await expect(page.locator('.qe-tint:not(.qe-own-tint)')).toHaveText(['#money', 'tomorrow']);
    await expect(own(page).filter({ hasText: 'Sun 27 Sep' })).toHaveClass(/gone/);
    await expect(summary(page)).toHaveText('Saves “Pay property tax” · Do Mon 28 Sep · Due Wed 30 Sep · #admin · #money');
    await page.keyboard.press('Enter');
    await expect.poll(() => stored(page, 'Pay property tax')).toMatchObject({ do: '2026-09-28', due: '2026-09-30', tags: ['admin', 'money'] });
    await expect(row(page, 'Pay property tax')).toContainText('→'); // it no longer belongs in Today: it lingers ([UI-46])
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => stored(page, 'Pay property tax')).toMatchObject({ do: '2026-09-27', tags: ['admin'] });
  });

  test('[CMD-44] the saved title is never read for fields; words changed in it are', async ({ app: page }) => {
    // Give a task a title ending in a date phrase, through the detail pane (which never reads fields).
    await title(page, 'Send invoice').dblclick();
    const paneTitle = page.getByLabel('Task details').getByRole('textbox', { name: 'Title' });
    await paneTitle.fill('Plan trip next week');
    await paneTitle.press('Enter');
    await expect(row(page, 'Plan trip next week')).toBeVisible();
    await editWithEnter(page, 'Plan trip next week');
    await expect(page.locator('.qe-tint:not(.qe-own-tint)')).toHaveCount(0);
    await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
    await page.keyboard.type(' #travel '); // the space ends the word, closing the tag list ([CMD-43])
    await expect(page.locator('.qe-tint:not(.qe-own-tint)')).toHaveText(['#travel']);
    await page.keyboard.press('Enter');
    await expect.poll(() => stored(page, 'Plan trip next week')).toMatchObject({ do: '2026-09-24', tags: ['travel'] });
  });

  test('[CMD-44] Esc cancels the title, typed fields and removed tints alike', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
    await page.keyboard.type(' later #money');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    await expect(row(page, 'Pay property tax')).toHaveAttribute('aria-selected', 'true'); // Esc only closed the editor
    expect(await stored(page, 'Pay property tax')).toMatchObject({ do: '2026-09-27', due: '2026-09-30', tags: ['admin'] });
    await expect(row(page, 'Pay property tax').locator('.chips')).toBeVisible();
  });

  test('[CMD-44] a click elsewhere saves; without a title Enter does nothing and a click elsewhere cancels', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
    await page.keyboard.type(' #money');
    await page.getByRole('heading', { level: 1 }).click();
    await expect(editor(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(page, 'Pay property tax'))?.tags).toEqual(['admin', 'money']);

    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('Backspace'); // the selected title
    await expect(summary(page)).toContainText('Needs a title');
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeFocused();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(editor(page)).toHaveCount(0);
    await expect(row(page, 'Pay property tax')).toBeVisible();
  });

  test('[CMD-44] nothing changed saves nothing', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('Enter');
    await expect(editor(page)).toHaveCount(0);
    await page.waitForTimeout(PAST_WAIT);
    await expect(page.getByText(/Rename|Edited/)).toHaveCount(0); // no undo step, so no toast
  });

  test('[CMD-44] [UI-53] a refresh while editing changes neither the text nor the tints', async ({ app: page }) => {
    await editWithEnter(page, 'Pay property tax');
    await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
    await page.keyboard.type(' soon');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Backspace');
    await syncedChange(page);
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveValue('Pay property tax soon');
    await expect(own(page)).toHaveText(['Sun 27 Sep', 'due Wed 30 Sep']);
  });
});
