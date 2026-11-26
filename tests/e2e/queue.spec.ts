// [CMD-47] Keys, clicks and commands take effect in the order they were made (ADR 053).
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { holdQueue, queueIdle, releaseQueue } from './support/queue';
import { activeTitle, row, taskPane } from './support/rows';
import { busyNotice, screenTitle, toast } from './support/landmarks';
import { entryRow } from './support/entry';
import { BUSY_TEXT } from '../../packages/core/src/busy';
import { BANNER_TEXT } from '../../packages/core/src/problems';
import { openViewByKey } from './support/screens';

test('[CMD-47] a key pressed right after switching views from the sidebar acts on the new view', async ({
  app: page,
}) => {
  for (const name of ['Anytime', 'Today', 'Anytime']) {
    // twice, both ways (pattern J)
    // The click and the key in one task, as a fast typist's events arrive: the key must wait for the
    // switch, whose query hasn't finished yet.
    await page.evaluate((view) => {
      const button = [...document.querySelectorAll<HTMLElement>('[aria-label=Views] button')].find((b) =>
        b.textContent?.trim().startsWith(view),
      );
      button?.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    }, name);
    await expect(screenTitle(page)).toHaveText(name);
    const selected = page.locator('[role=treeitem][aria-selected=true]');
    await expect(selected).toHaveCount(1);
    // The first row of the new view's list, not a row of the view before it.
    const first = await page.locator('[role=treeitem] .title').first().textContent();
    await expect(selected.locator('.title')).toHaveText(first ?? '');
  }
});

// [CMD-44] ADR 055: an edit or a click's command applies to the task it was made on, and a key to the
// selection the input before it left, even when a click changes the selection before it runs.
test.describe('pinned targets, with the queue held as a slow write would hold it', () => {
  test('[CMD-44] notes typed in the pane are saved to their task when another row is clicked meanwhile', async ({
    app: page,
  }) => {
    const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
    const title = taskPane(page).getByRole('textbox', { name: 'Title' });
    for (const [task, other, text] of [
      ['Send invoice', 'Call electrician about the inverter', 'Attach the timesheet'],
      ['Call electrician about the inverter', 'Send invoice', 'Ask about the warranty'],
    ] as const) {
      // twice (pattern J)
      await row(page, task).dblclick();
      await expect(title).toHaveValue(task);
      await notes.click();
      await notes.fill(text);
      await holdQueue(page);
      await row(page, other).click(); // the notes' save and this click both wait behind the held job
      await releaseQueue(page);
      await expect(title).toHaveValue(other);
      await expect(notes).not.toHaveValue(text);
      await row(page, task).click();
      await expect(title).toHaveValue(task);
      await expect(notes).toHaveValue(text);
    }
  });

  test('[CMD-44] text being typed stays with its task when a queued key moves the pane to another task', async ({
    app: page,
  }) => {
    const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
    const title = taskPane(page).getByRole('textbox', { name: 'Title' });
    for (const [task, text] of [
      ['Send invoice', 'Attach the timesheet'],
      ['Call electrician about the inverter', 'Ask about the warranty'],
    ] as const) {
      // twice (pattern J)
      await row(page, task).dblclick();
      await expect(title).toHaveValue(task);
      await page.getByRole('tree').focus(); // the key goes to the list, not a field
      await holdQueue(page);
      await page.keyboard.press('ArrowUp'); // queued: it moves the selection only after the notes are typed
      await notes.click();
      await notes.fill(text);
      await releaseQueue(page);
      await expect(title).not.toHaveValue(task); // the pane moved on while the field had focus
      await expect(notes).not.toHaveValue(text);
      await row(page, task).click();
      await expect(title).toHaveValue(task);
      await expect(notes).toHaveValue(text);
    }
  });

  test('[CMD-44] a property being typed stays with its task when a queued key moves the pane to another task', async ({
    app: page,
  }) => {
    const waiting = taskPane(page).getByRole('textbox', { name: 'Waiting on' });
    const title = taskPane(page).getByRole('textbox', { name: 'Title' });
    for (const [task, text] of [
      ['Send invoice', 'Accounts'],
      ['Call electrician about the inverter', 'The landlord'],
    ] as const) {
      // twice (pattern J)
      await row(page, task).dblclick();
      await expect(title).toHaveValue(task);
      await page.getByRole('tree').focus(); // the key goes to the list, not a field
      await holdQueue(page);
      await page.keyboard.press('ArrowUp'); // queued: it moves the selection only after the value is typed
      await waiting.click();
      await waiting.fill(text);
      await releaseQueue(page);
      await expect(title).not.toHaveValue(task); // the pane moved on while the field had focus
      await expect(waiting).not.toHaveValue(text);
      await row(page, task).click();
      await expect(title).toHaveValue(task);
      await expect(waiting).toHaveValue(text);
    }
  });

  test('[CMD-44] [CMD-47] a key pressed before a click acts on what was selected when it was pressed', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').click();
    await holdQueue(page);
    await page.keyboard.press('x');
    await row(page, 'Call electrician about the inverter').click();
    await releaseQueue(page);
    await expect(toast(page)).toContainText('Completed “Send invoice”');
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[CMD-44] a row’s checkbox completes that row when another row is clicked before it runs', async ({
    app: page,
  }) => {
    await holdQueue(page);
    await row(page, 'Call electrician about the inverter').getByRole('checkbox').click();
    await row(page, 'Send invoice').click();
    await releaseQueue(page);
    await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
    await expect(row(page, 'Send invoice')).toBeVisible();
  });
});

// [CMD-28] An Esc that waits behind the key that opens something closes it when its turn comes (the
// flaky [CMD-27] test, 2026-10-12: Enter, `n` and Esc in quick succession left the new entry row open).
test.describe('an Esc queued behind the key that opens something', () => {
  test('[CMD-28] [CMD-47] closes the entry row a queued N opens', async ({ app: page }) => {
    for (let i = 0; i < 2; i++) {
      // twice (pattern J)
      await holdQueue(page);
      await page.keyboard.press('n');
      await page.keyboard.press('Escape');
      await releaseQueue(page);
      await queueIdle(page);
      await expect(entryRow(page)).toHaveCount(0);
    }
  });

  test('[CMD-27] [CMD-28] [CMD-47] B-160: Enter then Esc keep the typed task, typed in the open row or typed ahead before it opens, behind a slow write', async ({
    app: page,
  }) => {
    // typed ahead: N, the title, Enter and Esc all wait; the Enter acts in the row at its turn (B-95), its task made before the Esc
    for (const [title, ahead] of [
      ['Oil the hinges', true],
      ['Call the glazier', true],
      ['Order the gate hinges', false],
      ['Ring the locksmith', false],
    ] as const) {
      // each twice (pattern J)
      if (ahead) await holdQueue(page);
      await page.keyboard.press('n');
      if (!ahead) await expect(entryRow(page)).toBeFocused();
      await page.keyboard.type(title); // ahead: for the row N opens (B-58)
      if (!ahead) await holdQueue(page);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      await releaseQueue(page);
      await queueIdle(page);
      await expect(entryRow(page)).toHaveCount(0);
      await expect(row(page, title)).toBeVisible();
    }
  });

  test('[CMD-28] [CMD-47] closes the Help or Settings screen a queued key opens', async ({ app: page }) => {
    const view = await screenTitle(page).textContent();
    for (const key of ['?', `${mod}+,`]) {
      // Help, then Settings
      await holdQueue(page);
      await page.keyboard.press(key);
      await page.keyboard.press('Escape');
      await releaseQueue(page);
      await queueIdle(page);
      await expect(screenTitle(page)).toHaveText(view ?? '');
    }
  });
});

// [CMD-28] Keys typed right after `F`, before the quick filter's field has the focus, are no shortcuts
// (the flaky [UI-46] test, 2026-10-12: the letters of "do <= today" ran on the selected task under load).
// `⌘2` stands for them: like every key, it does nothing while the field has the focus, and unlike the
// letters it doesn't depend on whether the field took the focus before its turn.
test('[CMD-28] [CMD-47] keys queued behind the F that opens the quick filter don’t run on the list', async ({
  app: page,
}) => {
  const heading = screenTitle(page);
  const view = await heading.textContent();
  for (let i = 0; i < 2; i++) {
    // twice (pattern J)
    await holdQueue(page);
    await page.keyboard.press('f');
    // arch-exception(e2e-screen-open): typed ahead into the quick filter behind the held queue, which opens no view; the opener's wait would wait on the hold
    await page.keyboard.press(`${mod}+2`); // Today, were it a shortcut
    await releaseQueue(page);
    await queueIdle(page);
    await expect(page.getByRole('search', { name: 'Quick filter' })).toBeVisible();
    await expect(heading).toHaveText(view ?? '');
    await page.keyboard.press('Escape'); // closes the quick filter for the next round
  }
});

// [UI-92] ADR 177: a slow job says the app is working and holds the keys behind it; no storage banner.
test('[UI-92] [CMD-47] a job slower than a second shows "Working…", holds the key pressed meanwhile, and raises no banner', async ({
  app: page,
}) => {
  const heading = screenTitle(page);
  for (const [key, view] of [
    [`${mod}+3`, 'Upcoming'],
    [`${mod}+4`, 'Anytime'],
  ] as const) {
    // twice (pattern J)
    await holdQueue(page);
    await page.keyboard.press(key);
    await expect(busyNotice(page)).toHaveText(BUSY_TEXT.working);
    await expect(heading).not.toHaveText(view); // the key waits behind the held job
    await expect(page.getByRole('alert').filter({ hasText: BANNER_TEXT.runtime })).toHaveCount(0);
    await releaseQueue(page);
    await queueIdle(page);
    await expect(heading).toHaveText(view);
    await expect(busyNotice(page)).toBeEmpty();
  }
});

// [UI-92] the owner, 2026-11-02: a change to thousands of tasks takes seconds; a turning ring says the app hasn't hung.
test('[UI-92] "Working…" has a ring beside it that turns, and stands still when the device asks for reduced motion', async ({
  app: page,
}) => {
  const ring = busyNotice(page).locator('[aria-hidden="true"]');
  for (const [motion, turns] of [
    ['no-preference', true],
    ['reduce', false],
  ] as const) {
    await page.emulateMedia({ reducedMotion: motion });
    await holdQueue(page);
    // arch-exception(e2e-screen-open): pressed behind the held queue, to show "Working…"; the opener's wait would wait on the hold
    await page.keyboard.press(`${mod}+3`);
    await expect(busyNotice(page)).toHaveText(BUSY_TEXT.working);
    await expect(ring).toBeVisible();
    expect(await ring.evaluate((e) => getComputedStyle(e).animationName !== 'none'), motion).toBe(turns);
    await releaseQueue(page);
    await queueIdle(page);
    await expect(ring).toHaveCount(0);
    await openViewByKey(page, 4);
    await queueIdle(page);
  }
});

// [CMD-28] B-58 (D63): a fast typist's title, typed while the key that opens the entry row still waits its turn.
test('[CMD-28] [CMD-47] N and a title typed while the queue is busy: every letter lands in the entry row, none runs on the list', async ({
  keyboardOnly: page,
}) => {
  await row(page, 'Send invoice').waitFor();
  await holdQueue(page); // as the start's later jobs hold it at 10,000 tasks (ADR 181)
  await page.keyboard.press('n');
  await page.keyboard.type('Fix the gate'); // x would complete a task, e would open the row editor, f the quick filter
  await releaseQueue(page);
  await expect(entryRow(page)).toBeFocused();
  await expect(entryRow(page)).toHaveValue('Fix the gate');
  await queueIdle(page);
  await expect(row(page, 'Send invoice')).toBeVisible(); // nothing was completed or moved
  await page.keyboard.press('Escape');
});

// [CMD-28] B-95 (D101): the row editor opens and takes the focus while letters typed before it still wait their turn.
test('[CMD-28] [CMD-47] Enter, a new title and Enter typed at once: the editor saves the title as typed, in order, and no letter runs on the list', async ({
  keyboardOnly: page,
}) => {
  await row(page, 'Send invoice').waitFor();
  await page.keyboard.press('ArrowDown'); // a task selected, the Enter's
  await queueIdle(page);
  const before = (await activeTitle(page)) ?? '';
  expect(before).not.toBe('');
  await holdQueue(page);
  await page.keyboard.press('Enter'); // the row editor, at its turn
  const afterEnter = holdQueue(page); // a second hold, behind the Enter's job: in effect once the editor has opened
  await page.keyboard.type('Ren'); // behind it: e would flag the task, n start a new one
  await releaseQueue(page); // the first hold: the editor opens and takes the focus
  await afterEnter;
  await expect(page.getByRole('tree').getByRole('combobox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('amed here'); // in the field now, while R, e, n still wait
  await page.keyboard.press('Enter');
  await releaseQueue(page);
  await queueIdle(page);
  await expect(row(page, 'Renamed here')).toBeVisible();
  await expect(entryRow(page)).toBeHidden(); // no N ran
  await expect(row(page, before)).toBeHidden(); // renamed, not a second task
});

test('[CMD-28] [CMD-47] ⌘K and a command’s name typed while the queue is busy: the palette opens with every letter', async ({
  keyboardOnly: page,
}) => {
  await row(page, 'Send invoice').waitFor();
  await holdQueue(page);
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type('Settings');
  await releaseQueue(page);
  const palette = page.getByRole('combobox', { name: 'Command palette' });
  await expect(palette).toBeFocused();
  await expect(palette).toHaveValue('Settings');
  await page.keyboard.press('Escape');
});
