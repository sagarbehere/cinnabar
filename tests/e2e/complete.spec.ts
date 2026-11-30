import type { Locator, Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { filterBy, pickerOpen } from './support/entry';
import { queueIdle } from './support/queue';
import { row, pointerAway } from './support/rows';
import { pastClickGuard, pastCountdown, pastStay, LONG_LINGER, SHORT_LINGER, WATCHED_LINGER } from './support/timing';
import { screenTitle, sidebar, toast } from './support/landmarks';
import { openViewByKey } from './support/screens';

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
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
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
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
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
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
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

  test('[CMD-33] ADR 241: with the pointer over the list a completed task keeps its row past its time, so a click lower down completes the task aimed at; the pointer leaving closes the rows up', async ({
    page,
  }) => {
    await openApp(page, { linger: SHORT_LINGER });
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    // three tasks without subtasks, one under another (a parent would ask first, [TREE-11])
    const [first, second, third] = ['Force-quit and reopen', 'Simulate storage pressure', 'Relay on sync host'].map(
      (title) => row(page, title),
    ) as [Locator, Locator, Locator];
    await first.getByRole('checkbox').click(); // the pointer stays over the list
    await page.waitForTimeout(pastStay(SHORT_LINGER)); // its time is up: not held, it would have gone, and the rest slid up
    await expect(first.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    const aimed = (await third.boundingBox())!.y;
    await third.getByRole('checkbox').click();
    expect((await third.boundingBox())?.y).toBe(aimed); // nothing moved under the pointer
    await expect(third.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await expect(second.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await sidebar(page).hover(); // the pointer leaves the list
    await expect(first).toHaveCount(0);
    await expect(third).toHaveCount(0); // both, in one move
    await expect(second).toBeVisible();
  });

  test('[CMD-33] a checkbox click right after a row leaves is ignored, so a quick second click completes nothing', async ({
    app: page,
  }) => {
    const first = row(page, 'Call electrician about the inverter');
    // The row drawn right below it: the one that slides up under the pointer.
    const belowId = await first.evaluate((el) => {
      const rows = [...document.querySelectorAll('[role=treeitem]')];
      return rows[rows.indexOf(el) + 1]!.id;
    });
    const below = page.locator(`[id="${belowId}"]`);
    const box = (await first.getByRole('checkbox').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // The second click goes from inside the page the moment the row leaves: from the test, waiting
    // for the row to go and then clicking can take longer than the guard on a slow machine.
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
            target.closest<HTMLElement>('[role=checkbox]')?.click(); // the row below is now under the pointer
            resolve(target.closest('[role=treeitem]')?.id ?? '');
          }).observe(document.body, { childList: true, subtree: true });
        }),
      [x, y] as const,
    );
    await page.mouse.click(x, y);
    await page.keyboard.press('ArrowDown'); // ADR 241: a key lets go of the hold, so the row leaves under the resting pointer
    expect(await clicked).toBe(belowId);
    await expect(first).toHaveCount(0);
    await queueIdle(page); // an ignored click queued nothing
    await expect(below.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”'); // only that one
    // A deliberate click a moment later works as usual.
    await page.waitForTimeout(pastClickGuard());
    await below.getByRole('checkbox').click();
    await expect(below.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await pointerAway(page);
    await expect(below).toHaveCount(0);
  });
});
