// [CMD-61] ADR 204 decisions 21–25: a repeating task completed is held, drawn as it was, checked, where it was. Which rows
// are held and where is `withHeld`'s and `drawnBranches`' (`display.test.ts`), taking a step back `task.undoCompletion`'s
// (`repeat-commands.test.ts`): this proves the wiring, each end of the hold, and each path to a held row.
import type { Locator, Page } from '@playwright/test';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { expect, openApp, test } from './support/fixtures';
import { startSelecting } from './support/phone';
import { storedTask, syncedChange } from './support/device';
import { mod } from './support/keys';
import { doneCopies, repeatSelection } from './support/perf';
import { row, taskPane } from './support/rows';
import { screenTitle, toast } from './support/landmarks';
import { pastClickGuard, LONG_LINGER, pastCountdown, WATCHED_LINGER } from './support/timing';
import { openViewByKey } from './support/screens';

const ELECTRICIAN = 'Call electrician about the inverter'; // do Sun 27 Sep, today
const QUOTED = '“Call electrician about the…”';
const INVOICE = 'Send invoice'; // in Today too

/** Gives `title` a daily repeat from its do date (today: it stays today), as the picker's Enter does. */
async function repeatDaily(page: Page, title: string) {
  await row(page, title).click();
  await repeatSelection(page, 'every day');
}
const checkbox = (r: Locator) => r.getByRole('checkbox');
/** Every row titled `title` (`row` is the first). */
const rows = (page: Page, title: string) => page.getByRole('treeitem').filter({ hasText: title });

test.describe('a repeating task’s held row', () => {
  test('[CMD-61] [UI-48] completed, it is held as it was, checked, and the selection moves on at once: ↑ passes over it, X X moves it forward once; then it goes', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED_LINGER }); // its checks run while the row is held (R-311)
    await repeatDaily(page, ELECTRICIAN);
    const held = row(page, ELECTRICIAN);
    await page.keyboard.press('x');
    await expect(toast(page)).toContainText(`Completed ${QUOTED} · next Mon 28 Sep`);
    await expect(checkbox(held)).toHaveAttribute('aria-checked', 'true'); // as it was, checked: not the task at its next date
    await expect(held).toHaveAttribute('aria-selected', 'false'); // the selection moved on
    await page.keyboard.press('ArrowUp');
    await expect(held).toHaveAttribute('aria-selected', 'false'); // passed over
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('x'); // another task's: the held one isn't selected
    expect(await doneCopies(page)).toBe(1); // moved forward once: one occurrence done
    await expect(held).toHaveCount(0, { timeout: pastCountdown(WATCHED_LINGER) }); // tomorrow: out of Today
  });

  test('[CMD-61] where it still matches at its next date, the held row is drawn where it was, alone; then the task is drawn as it is now', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED_LINGER });
    await repeatDaily(page, ELECTRICIAN);
    await repeatSelection(page, null);
    await row(page, ELECTRICIAN).click();
    await page.keyboard.press('d');
    await page.getByRole('option', { name: /Tomorrow/ }).click(); // do Mon 28 Sep
    await repeatSelection(page, 'every day');
    await openViewByKey(page, 3); // Upcoming: open, do after today, by day
    await expect(screenTitle(page)).toHaveText('Upcoming');
    await row(page, ELECTRICIAN).click();
    await page.keyboard.press('x');
    await expect(toast(page)).toContainText(`Completed ${QUOTED} · next Tue 29 Sep`);
    await expect(rows(page, ELECTRICIAN)).toHaveCount(1); // the held row alone: the live one, under Tue 29 Sep, left out
    await expect(checkbox(row(page, ELECTRICIAN))).toHaveAttribute('aria-checked', 'true');
    await expect(checkbox(row(page, ELECTRICIAN))).toHaveAttribute('aria-checked', 'false', {
      timeout: pastCountdown(WATCHED_LINGER),
    });
    await expect(rows(page, ELECTRICIAN)).toHaveCount(1);
  });

  test('[CMD-61] [DATA-57] not where its done copy shows: the copy is the checked row, and the task moves at once', async ({
    page,
  }) => {
    await openApp(page, { linger: LONG_LINGER }); // a hold would last the whole test
    await openViewByKey(page, 7); // All tasks, which lists done tasks
    await expect(screenTitle(page)).toHaveText('All tasks');
    await repeatDaily(page, ELECTRICIAN);
    await page.keyboard.press('x');
    await expect(toast(page)).toContainText(`Completed ${QUOTED} · next Mon 28 Sep`);
    await expect(rows(page, ELECTRICIAN)).toHaveCount(2); // the copy, done, and the task, open at its next date
    await expect(page.locator(`[role=treeitem][data-held]`)).toHaveCount(0);
  });

  test('[CMD-61] the hold ends at once when its step is undone, when another device changes the task, and on leaving the view', async ({
    page,
  }) => {
    await openApp(page, { linger: LONG_LINGER }); // only the end being tested can end it
    await repeatDaily(page, ELECTRICIAN);
    await repeatDaily(page, INVOICE);
    const electrician = row(page, ELECTRICIAN);
    await electrician.click();
    await page.keyboard.press('x');
    await expect(checkbox(electrician)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press(`${mod}+z`); // the step undone
    await expect(checkbox(electrician)).toHaveAttribute('aria-checked', 'false');
    expect((await storedTask(page, ELECTRICIAN))?.do).toBe(FIXTURE_TODAY);

    await electrician.click();
    await page.keyboard.press('x');
    await expect(checkbox(electrician)).toHaveAttribute('aria-checked', 'true');
    await syncedChange(page, { title: ELECTRICIAN }); // another device edits its notes
    await expect(electrician).toHaveCount(0); // drawn as it is now: tomorrow, out of Today

    const invoice = row(page, INVOICE);
    await page.waitForTimeout(pastClickGuard()); // [CMD-33] ADR 242: a click right after another device's change moved the rows is ignored
    await invoice.click();
    await page.keyboard.press('x');
    await expect(checkbox(invoice)).toHaveAttribute('aria-checked', 'true');
    await openViewByKey(page, 3);
    await expect(screenTitle(page)).toHaveText('Upcoming');
    await openViewByKey(page, 2);
    await expect(screenTitle(page)).toHaveText('Today');
    await expect(invoice).toHaveCount(0);
  });

  test('[CMD-61] a held row is inert: a click selects nothing and opens nothing, it has no menu; its checkbox takes back its step, and the step’s toast goes', async ({
    page,
  }) => {
    await openApp(page, { linger: LONG_LINGER });
    await repeatDaily(page, ELECTRICIAN);
    const held = row(page, ELECTRICIAN);
    await page.keyboard.press('x');
    await expect(checkbox(held)).toHaveAttribute('aria-checked', 'true');
    await held.locator('.title').click();
    await held.locator('.title').dblclick();
    await expect(held).toHaveAttribute('aria-selected', 'false');
    await expect(taskPane(page)).toBeHidden();
    await held.click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Task actions' })).toBeHidden();
    await expect(checkbox(held)).toHaveAttribute('title', /^Undo completion/);
    await checkbox(held).click();
    await expect(checkbox(held)).toHaveAttribute('aria-checked', 'false'); // back as it was, and it stays
    await expect(toast(page)).toBeEmpty();
    expect((await storedTask(page, ELECTRICIAN))?.do).toBe(FIXTURE_TODAY);
  });

  test('@phone [CMD-61] [UI-85] on the phone a held row takes no swipe, and its checkbox takes back its step in the selection mode too', async ({
    page,
  }) => {
    await openApp(page, { linger: LONG_LINGER });
    await row(page, ELECTRICIAN).tap(); // its screen, with it selected
    await repeatSelection(page, 'every day');
    await page.getByRole('button', { name: 'Back' }).tap();
    const held = row(page, ELECTRICIAN);
    await checkbox(held).tap();
    await expect(checkbox(held)).toHaveAttribute('aria-checked', 'true');
    const box = await held.boundingBox();
    if (!box) throw new Error('no row drawn');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); // a swipe right, as phone-swipe.spec.ts draws one
    await page.mouse.down();
    for (let step = 1; step <= 8; step++)
      await page.mouse.move(box.x + box.width / 2 + (box.width * 0.45 * step) / 8, box.y + box.height / 2);
    await page.mouse.up();
    await expect(checkbox(held)).toHaveAttribute('aria-checked', 'true'); // nothing ran
    await startSelecting(page);
    await checkbox(held).tap(); // held, it is still a control in the selection mode
    await expect(held.locator('.checkbox')).not.toHaveClass(/done/); // back as it was: in the selection mode only drawn (R-292)
    expect((await storedTask(page, ELECTRICIAN))?.do).toBe(FIXTURE_TODAY);
  });
});
