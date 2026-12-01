import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { filterBy, pickerOpen } from './support/entry';
import { row } from './support/rows';
import { pastClickGuard, pastCountdown, LONG_LINGER, WATCHED_LINGER } from './support/timing';
import { help, screenTitle, toast } from './support/landmarks';
import { openHelp, openViewByKey } from './support/screens';
import { WAKE_WORDS } from '../../packages/core/src/wake-log';

/** Selects the task and sets its do date to tomorrow, so it leaves the view: it lingers ([UI-46]). */
async function editOut(page: Page, title: string) {
  await row(page, title).click();
  await page.keyboard.press('d');
  await pickerOpen(page, 'Do date');
  await page.getByRole('option', { name: /Tomorrow/ }).click();
  await expect(row(page, title)).toHaveClass(/leaving/);
}

test.describe('completing', () => {
  test('[CMD-33] completing keeps the task a moment, ticked, with no ring or destination, and a named Undo toast at once; then it leaves; Undo brings it back', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED_LINGER }); // its checks run while the task stays (R-311)
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    const task = row(page, 'Call electrician about the inverter');
    await task.getByRole('checkbox').click();
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
    await expect(task.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true'); // ADR 192: still there, ticked
    await expect(task).not.toHaveClass(/leaving/); // not dimmed, no "→ …"
    await expect(task.locator('.countdown')).toHaveCount(0);
    await expect(task).toHaveCount(0, { timeout: pastCountdown(WATCHED_LINGER) });
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(task).toBeVisible();
    await expect(task.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');

    // A parent: its open subtasks are completed with it, and the toast says so.
    await row(page, 'Evolu spike').getByRole('checkbox').click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: /Complete all/ })
      .click(); // [TREE-11] it asks first
    await expect(toast(page)).toContainText(/Completed “Evolu spike” and \d+ subtasks/);
  });

  test('[CMD-33] ADR 242’s amendment: two ticks a moment apart leave together, in one move', async ({ page }) => {
    await openApp(page, { linger: WATCHED_LINGER }); // the second tick lands while the first still stays
    const first = row(page, 'Call electrician about the inverter');
    await expect(first).toBeVisible();
    const second = row(page, 'Send invoice');
    await first.getByRole('checkbox').click();
    await page.waitForTimeout(pastClickGuard()); // a moment later
    await second.getByRole('checkbox').click();
    await expect(first).toHaveCount(0, { timeout: pastCountdown(WATCHED_LINGER) });
    expect(await second.count()).toBe(0); // gone in the same move, not a moment after the first
  });

  test('[CMD-33] a view that still lists done tasks keeps the task, checked; one reopened in the Logbook stays a moment, unticked, then leaves', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED_LINGER }); // its checks run while the task stays (R-311)
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await openViewByKey(page, 7); // All tasks
    await expect(screenTitle(page)).toHaveText('All tasks');
    const task = row(page, 'Call electrician about the inverter');
    const box = task.getByRole('checkbox');
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'true');
    await expect(task).toBeVisible();
    await page.waitForTimeout(pastClickGuard());
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'false');
    await expect(toast(page)).toContainText('Reopened “Call electrician about the…”');

    await openViewByKey(page, 6); // Logbook: reopening takes a task out, after a moment
    const done = page.locator('[role=treeitem]:not(.dimmed)').first(); // a done task, not a parent shown for context
    await expect(done.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true'); // the Logbook's list has loaded
    const title = await done.locator('.title').innerText();
    await done.getByRole('checkbox').click();
    await expect(row(page, title).getByRole('checkbox')).toHaveAttribute('aria-checked', 'false'); // ADR 192: it stays a moment
    await expect(row(page, title)).toHaveCount(0, { timeout: pastCountdown(WATCHED_LINGER) });
  });

  test('[CMD-33] completing a task whose countdown is running ends the countdown: the task stays a moment, ticked, then leaves', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED_LINGER }); // its checks run while the task stays (R-311)
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await editOut(page, 'Call electrician about the inverter');
    const task = row(page, 'Call electrician about the inverter');
    await page.keyboard.press('x');
    await expect(task.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await expect(task).not.toHaveClass(/leaving/); // its ring and "→ …" gone
    await expect(task).toHaveCount(0, { timeout: pastCountdown(WATCHED_LINGER) });
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
  });

  test('[UI-46] a done task edited out of a view that lists done tasks lingers like any other, not struck through', async ({
    page,
  }) => {
    await openApp(page, { linger: LONG_LINGER });
    await openViewByKey(page, 7); // All tasks lists done tasks too
    await expect(screenTitle(page)).toHaveText('All tasks');
    const task = row(page, 'Call electrician about the inverter');
    await task.getByRole('checkbox').click();
    await expect(task.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await filterBy(page, 'do <= today'); // narrow All tasks so that a do date can take the task out
    await expect(task).toBeVisible();
    await editOut(page, 'Call electrician about the inverter');
    await expect(task).toContainText('hidden by the quick filter');
    await expect(task.locator('.title')).not.toHaveCSS('text-decoration-line', 'line-through');
  });

  test('[CMD-33] [UI-113] ADR 242’s amendment: watching, a checkbox click right after a row leaves goes through, and Diagnostics says so', async ({
    page,
  }) => {
    await openApp(page, { wakeLog: true });
    // Two tasks without subtasks, one under the other (a parent would ask first, [TREE-11]): the one completed, and the
    // one that slides under the pointer.
    const first = row(page, 'Force-quit and reopen');
    await expect(first).toBeVisible();
    const belowId = (await row(page, 'Simulate storage pressure').getAttribute('id'))!;
    const below = page.locator(`[id="${belowId}"]`);
    const box = (await first.getByRole('checkbox').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // The click goes from inside the page the moment the row leaves: from the test, waiting for the row to go and then
    // clicking can take longer than the guard on a slow machine.
    const clicked = first.evaluate(
      (el, [px, py]: readonly [number, number]) =>
        new Promise<string>((resolve) => {
          const id = el.id;
          new MutationObserver((_, obs) => {
            if (document.getElementById(id)) return;
            obs.disconnect();
            const target = document.elementFromPoint(px, py)!;
            for (const type of ['pointerdown', 'pointerup'])
              target.dispatchEvent(
                new PointerEvent(type, { bubbles: true, clientX: px, clientY: py, isPrimary: true, button: 0 }),
              );
            // a mouse's click (detail 1), as a person's is: a script's .click() has none, which reads as a key's
            target
              .closest<HTMLElement>('[role=checkbox]')
              ?.dispatchEvent(
                new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: px, clientY: py }),
              );
            resolve(target.closest('[role=treeitem]')?.id ?? '');
          }).observe(document.body, { childList: true, subtree: true });
        }),
      [x, y] as const,
    );
    await page.mouse.click(x, y);
    expect(await clicked).toBe(belowId); // the row below slid under the spot
    await expect(below.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true'); // watching: it went through
    await openHelp(page);
    const screen = help(page);
    await screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'Diagnostics' }).click();
    await expect(
      screen
        .getByRole('region', { name: WAKE_WORDS.log })
        .getByRole('listitem')
        .filter({ hasText: 'Click guard (watching): a checkbox' }),
    ).toHaveCount(1);
  });
});
