// Quick entry in the entry row (ADR 039): fields typed with the title.
import type { Page } from '@playwright/test';
import { entryOpen, expect, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

/** A task's stored fields, by title. */
async function stored(page: Page, title: string) {
  return page.evaluate(async (t) => {
    type Storage = { query(q: unknown): Promise<Record<string, unknown>[]> };
    const storage = (window as unknown as { __todos: { context(): { core: { storage: Storage } } } }).__todos.context().core.storage;
    const [task] = await storage.query({ sql: 'SELECT id, title, do_date, due_date, deadline, someday FROM task WHERE title = ? AND isDeleted IS NOT 1', params: [t] });
    if (!task) return null;
    const tags = await storage.query({ sql: 'SELECT tag FROM task_tag WHERE task_id = ? AND isDeleted IS NOT 1 ORDER BY tag', params: [task.id] });
    const props = await storage.query({
      sql: 'SELECT p.key AS key, tp.value AS value FROM task_prop tp JOIN property_def p ON p.id = tp.property_id WHERE tp.task_id = ? AND tp.isDeleted IS NOT 1 ORDER BY p.key', params: [task.id],
    });
    return { do: task.do_date, due: task.due_date, deadline: task.deadline, someday: task.someday, tags: tags.map((r) => r.tag), props: Object.fromEntries(props.map((r) => [r.key, JSON.parse(String(r.value))])) };
  }, title);
}

const summary = (page: Page) => page.locator('.qe-summary');
const tints = (page: Page) => page.locator('.qe-tint');
const list = (page: Page) => page.getByRole('listbox');

async function newTask(page: Page) {
  await page.keyboard.press(`${mod}+N`);
  return entryOpen(page);
}

test('[CMD-36] [UI-68] recognised parts are tinted, the line under the row says what Enter creates, and Enter creates it', async ({ app: page }) => {
  await newTask(page);
  await page.keyboard.type('Call mum about the insurance #calls tomorrow due fri');
  await expect(tints(page)).toHaveText(['#calls', 'tomorrow', 'due fri']);
  await expect(summary(page)).toHaveText('Creates “Call mum about the insurance” · Do Mon 28 Sep · Due Fri 2 Oct · #calls');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Call mum about the insurance')).toBeVisible();
  await expect.poll(() => stored(page, 'Call mum about the insurance')).toMatchObject({ do: '2026-09-28', due: '2026-10-02', tags: ['calls'] });
});

test('[CMD-38] [CMD-39] words at the end, as dictated, set properties; the full stop is ignored', async ({ app: page }) => {
  await newTask(page);
  await page.keyboard.type('Fix the gutter estimate 1 hour priority P1 tag home deadline October 15.');
  await expect(tints(page)).toHaveText(['estimate 1 hour', 'priority P1', 'tag home', 'deadline October 15']);
  await expect(summary(page)).toHaveText('Creates “Fix the gutter” · Deadline Thu 15 Oct · #home · Priority P1 · Estimate 1h');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await stored(page, 'Fix the gutter'))?.tags).toEqual(['home']);
  const t = await stored(page, 'Fix the gutter');
  expect(t).toMatchObject({ deadline: '2026-10-15', props: { estimate: 60 } });
  expect(t?.props).toHaveProperty('priority');
});

test('[CMD-36] with nothing left for the title, Enter creates nothing and the line says so', async ({ app: page }) => {
  const input = await newTask(page);
  await page.keyboard.type('#calls tomorrow');
  await expect(summary(page)).toContainText('Needs a title');
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('#calls tomorrow');
});

test('[CMD-41] Backspace right after a part was recognised keeps it as text; so does clicking its tint', async ({ app: page }) => {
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

test('[CMD-43] "/" opens the field menu, then the value list; the list takes Enter, Tab, arrows and Esc', async ({ app: page }) => {
  const input = await newTask(page);
  await page.keyboard.type('Fix the gutter /');
  await expect(list(page).getByRole('option')).toHaveText([
    'Do datedate', 'Due datedate', 'Deadlinedate', 'Tagstags', 'Inboxyes', 'Somedayyes',
    'Priorityselect', 'Energyselect', 'Estimateduration', 'Contextmulti-select', 'Waiting ontext',
  ]);
  await expect(list(page)).toContainText('Your properties');
  await page.keyboard.type('pr');
  await expect(list(page).getByRole('option')).toHaveText(['Priorityselect']);
  await page.keyboard.press('Tab'); // chooses; doesn't indent
  await expect(input).toHaveValue('Fix the gutter /Priority ');
  await expect(list(page).getByRole('option')).toHaveText(['P1', 'P2', 'P3', 'P4']);
  await page.keyboard.press('ArrowDown');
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
  await expect.poll(async () => Object.keys((await stored(page, 'Fix the gutter'))?.props ?? {})).toEqual(['priority']);
  await expect(page.locator('.entry-input')).toHaveCount(0);
  await expect(row(page, 'Fix the gutter')).toHaveAttribute('aria-level', '1'); // Tab didn't indent
});

test('[CMD-43] "#" completes existing tags; picking one keeps the entry open', async ({ app: page }) => {
  const input = await newTask(page);
  await page.keyboard.type('Ring the plumber #ca');
  await expect(list(page).getByRole('option').first()).toHaveText('#calls');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('Ring the plumber #calls ');
  await expect(input).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await stored(page, 'Ring the plumber'))?.tags).toEqual(['calls']);
});

test('[CMD-42] [UI-42] a typed date wins over Today’s rule, and the task is marked with where it went', async ({ app: page }) => {
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await newTask(page);
  await page.keyboard.type('Book the car service next fri');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Book the car service')).toContainText('→ Upcoming · Fri 2 Oct');
  await expect.poll(async () => (await stored(page, 'Book the car service'))?.do).toBe('2026-10-02');
});

test('[CMD-36] typed fast, Enter straight after the text creates the task with its fields', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+N`);
  await page.keyboard.type('Water the plants tomorrow');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Feed the cat someday');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await stored(page, 'Water the plants'))?.do).toBe('2026-09-28');
  await expect.poll(async () => (await stored(page, 'Feed the cat'))?.someday).toBe(1);
});
