import { APP, expect, test, loadPage } from './support/fixtures';
import { mod } from './support/keys';
import { holdQueue, queueIdle, releaseQueue } from './support/queue';
import { syncedChange } from './support/device';
import { row } from './support/rows';
import { toast } from './support/landmarks';

// [UI-72] Toasts (ADR 060). Timed parts run on Playwright's clock, so nothing really waits 6 s.

test.describe('toasts', () => {
  test('[UI-72] after ⌘Z the toast goes, so its Undo can’t undo the action before', async ({ app: page }) => {
    await row(page, 'Send invoice').getByRole('checkbox').click();
    await expect(toast(page)).toContainText('Completed “Send invoice”');
    await row(page, 'Call electrician about the inverter').getByRole('checkbox').click();
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
    await page.keyboard.press(`${mod}+z`); // undoes the second
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
    await expect(toast(page)).toBeEmpty(); // no Undo left that would reopen "Send invoice"
    await expect(row(page, 'Send invoice')).toHaveCount(0);
  });

  test('[CMD-46] ⌘Z after another device changed the same task: the toast says it can’t be undone, and the change stays', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').getByRole('checkbox').click();
    await expect(toast(page)).toContainText('Completed “Send invoice”');
    await syncedChange(page, { title: 'Send invoice', values: { completed_at: '2026-09-27T12:00:00.000Z' } }); // the phone touched its completion
    await page.keyboard.press(`${mod}+z`);
    await expect(toast(page)).toContainText('Completed “Send invoice”: can’t be undone, it changed since.');
    await expect(row(page, 'Send invoice')).toHaveCount(0); // still done, so not in Today
  });

  test('[UI-72] a click on Undo after a ⌘Z still waiting in the queue undoes nothing more', async ({ app: page }) => {
    await row(page, 'Send invoice').getByRole('checkbox').click();
    await row(page, 'Call electrician about the inverter').getByRole('checkbox').click();
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
    await holdQueue(page);
    await page.keyboard.press(`${mod}+z`); // waits behind the hold
    await toast(page).getByRole('button', { name: 'Undo' }).click(); // the toast still shows: its job queues after ⌘Z
    await releaseQueue(page);
    await queueIdle(page); // both jobs have run
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0); // the toast's job saw the history had moved on
  });

  test('[UI-72] a click on Undo leaves the focus where it was: the list keeps its keys', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('x'); // complete it from the keyboard: the list has the focus
    const tree = page.getByRole('tree');
    await expect(tree).toBeFocused();
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(tree).toBeFocused();
  });

  test('[UI-72] the status region is there before any toast, so the first one is announced', async ({ app: page }) => {
    await expect(toast(page)).toHaveCount(1);
    await expect(toast(page)).toBeEmpty();
  });

  test('[UI-72] it stays 6 s, and while the pointer is on it or focus is inside it; 6 s after they leave, it goes', async ({
    page,
  }) => {
    await page.clock.install();
    await loadPage(page, APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await row(page, 'Send invoice').getByRole('checkbox').click();
    const pill = toast(page).getByText('Completed “Send invoice”');
    await expect(pill).toBeVisible();
    await queueIdle(page); // the completion's refresh runs on real time: let it end before jumping the fake clock, or its busy timers fire ([UI-92])
    await page.clock.runFor(5_000);
    await expect(pill).toBeVisible();
    await page.clock.runFor(1_000);
    await expect(toast(page)).toBeEmpty();

    await row(page, 'Call electrician about the inverter').getByRole('checkbox').click();
    await toast(page).getByRole('button', { name: 'Undo' }).hover();
    await queueIdle(page); // the completion's refresh runs on real time: let it end before jumping the fake clock, or its busy timers fire ([UI-92])
    await page.clock.runFor(60_000);
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
    await page.mouse.move(0, 0);
    // Playwright's clock also runs on in real time between steps: a full second of margin, as above, so a busy machine
    // doesn't take the toast before the check
    await page.clock.runFor(5_000);
    await expect(toast(page)).not.toBeEmpty(); // a fresh 6 s from leaving
    await page.clock.runFor(1_000);
    await expect(toast(page)).toBeEmpty();

    // Keyboard focus inside it holds it too.
    await row(page, 'Renew car insurance').getByRole('checkbox').click();
    await toast(page).getByRole('button', { name: 'Undo' }).focus();
    await queueIdle(page); // the completion's refresh runs on real time: let it end before jumping the fake clock, or its busy timers fire ([UI-92])
    await page.clock.runFor(60_000);
    await expect(toast(page)).toContainText('Completed “Renew car insurance”');
    await page.getByRole('tree').focus();
    await page.clock.runFor(6_000);
    await expect(toast(page)).toBeEmpty();
  });
});
