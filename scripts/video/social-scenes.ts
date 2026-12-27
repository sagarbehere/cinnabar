/**
 * The social cut's script (docs/video.md, "The social cut"): a silent clip of about 45 s (up to 60), captions burned in, for a
 * launch post. Three things Cinnabar puts together: subtasks as deep as you need, any filter kept as a view, and the
 * person's own AI assistant changing their tasks for real through Cinnabar's agent, then undoing its change. The
 * requests are sent to Claude as written here, in one conversation, and its tool calls and answers shown as they came
 * (assistant.ts, chat.ts); its waits are real.
 */
import type { Locator, Page } from '@playwright/test';
import { projectLinks } from '../lib/build-info';
import { siteHost } from './cards';
import { CAPTIONS, PACING } from './pacing';
import { writesOf } from './assistant';
import { toolLine } from './chat';
import type { BeatScript } from './record';

/** The project's website as written (cinnabar.app); a fork that names none has no end card's call to action. */
const WEBSITE = projectLinks().website;
const SITE = WEBSITE === null ? null : siteHost(WEBSITE);

/**
 * The text hook on the first frame, under the name: the website's own words for the agent ("within limits you set"),
 * broken where its phrase breaks.
 */
export const HOOK = 'A local-first to-do app for nested lists.\nYour AI assistant can use it too.';
/** The end card's line and closing words (the caption over it calls to action): no platforms, which date a video. */
export const END_CARD = {
  // the hook's "local-first", made specific: sync, encrypted, through a relay of your own (the site's own claims)
  line: 'Free and open source.\nSyncs end-to-end encrypted, through a relay you can run yourself.',
  action: 'Everything to do. Nothing to give up.',
};
/** The opening's length: the name and the hook read, at the captions' pace, before anything moves. */
const OPENING_SEC = 3.0;

/** The view the clip opens on (the demo account pins it). */
export const OPENING_VIEW = 'Move house';
export const PINNED = [OPENING_VIEW] as const;
/** The filter typed, and the name the new view is given (short enough to show whole in the sidebar). */
const FILTER = 'deadline within next 7d';
const VIEW_NAME = 'This week';
/** What the assistant is asked, in one conversation, as sent and as its window shows it. */
const REQUESTS = {
  add: 'Add “Book the cleaners” to Move house, with a deadline in three days.',
  undo: 'Undo the task you just added.',
} as const;
/**
 * The agent's tool each request must have been done with, or the take is refused: the captions say what it did (an
 * undo done as a delete would show `delete_task` under "It can undo its own change").
 */
const DONE_WITH = { add: 'create_task', undo: 'undo' } as const;
/** The task the first request adds: its deadline lands it in the view just made. */
const ADDED = 'Book the cleaners';
/** A request is sent once its beat's caption has been read a moment, so two new texts never arrive together. */
const SEND_AFTER_SEC = 1.2;
/**
 * How long an answer is held before the next beat: the last long enough to read; an earlier one briefly, as the window
 * keeps it in view while the next beat's caption is read.
 */
const HOLD_ANSWER = { add: PACING.hold, undo: null } as const;

/** What a beat asks of the assistant (one conversation, in turn): its answer and the tools it called, each call told. */
export interface Asking {
  ask: (
    prompt: string,
    o?: { onTool?: (name: string, input: unknown) => void },
  ) => Promise<{ text: string; tools: readonly string[] }>;
}

const sidebar = (page: Page, view: string) =>
  page.getByRole('navigation').getByRole('button', { name: new RegExp(`^${view}`) });
const row = (page: Page, title: string) => page.getByRole('treeitem', { name: new RegExp(`Complete ${title}`) });
const title = (page: Page, text: string) => row(page, text).getByText(text, { exact: true }).last();
const main = (page: Page) => page.getByRole('main');
const bar = (page: Page) => page.getByRole('search', { name: 'Quick filter' });
const header = (page: Page) => page.locator('header.header');
const wait = (page: Page, sec: number) => page.waitForTimeout(Math.max(0, sec) * 1000);

type Stage = Parameters<NonNullable<BeatScript['act']>>[0];

/**
 * Sends request `name` to `assistant` (one conversation) once its caption has been read a moment, marking it, each tool
 * call and the answer for the window (chat.ts); `then` runs while Claude works (the change arriving in the list);
 * resolves once the answer has been on screen long enough to read.
 */
async function asked(assistant: Asking, s: Stage, name: keyof typeof REQUESTS, then: () => Promise<void>) {
  await s.until(SEND_AFTER_SEC);
  s.mark(`ask:${name}`, REQUESTS[name]);
  // awaited together: a failed request rejects at once, not after the change it never made was waited for
  const [, { text, tools }] = await Promise.all([
    then(),
    assistant.ask(REQUESTS[name], { onTool: (tool, input) => s.mark(`tool:${name}`, toolLine(tool, input)) }),
  ]);
  // exactly the write its caption describes: a failed undo followed by a delete would remove the row all the same
  const wrote = writesOf(tools);
  if (wrote.length !== 1 || wrote[0] !== DONE_WITH[name])
    throw new Error(
      `Claude did “${REQUESTS[name]}” writing with ${wrote.join(', ') || 'nothing'}, not ${DONE_WITH[name]} alone: record again`,
    );
  s.mark(`answer:${name}`, text);
  // the beat holds its last change PACING.hold anyway: the answer's own hold is what it needs beyond that
  await wait(s.page, (HOLD_ANSWER[name] ?? text.length / CAPTIONS.cps) - PACING.hold);
}

/** The task typed in quick entry, as a person would say it: what the app reads from it shown before it is made. */
const SAID = 'Return the keys friday 5pm #errands ';

/** A task typed the way it would be said, zoomed while it is typed, its reading ringed, then made. */
async function quickEntry(s: Stage) {
  await s.click(main(s.page).getByRole('button', { name: 'New task', exact: true }).first(), 0.5);
  await s.restPointer(); // not over the line while it is typed close up
  // the entry row opens under Move house's last subtask: that row and the room below it, where the line is typed
  const last = await title(s.page, 'Change address at the bank').boundingBox();
  const list = await main(s.page).boundingBox();
  if (!last || !list) throw new Error('Move house’s last subtask isn’t on screen');
  // narrow enough for 1.5× to show it whole: a wider area made the zoom fall back and take in the sidebar's edge
  const x = Math.max(list.x + 8, last.x - 40);
  await s.zoom({ x, y: last.y - 10, width: 470, height: 200 }, 1.5, { within: main(s.page) });
  await s.type(SAID);
  await s.ring(s.page.getByText(/^Creates/)); // what the app read: the date, the time, the tag
  await wait(s.page, 1.6);
  await s.ring(null);
  await s.press('Enter');
  await s.press('Escape'); // the entry closed: the next beat starts on the list
  await s.zoom(null, 1);
}

/** A subtask typed under Pack the kitchen, three levels down, zoomed while it is typed. */
async function nest(s: Stage) {
  await s.hideToast(); // quick entry's "New subtask"
  await s.click(title(s.page, 'Pack the kitchen'), 0.6, 'after', { button: 'right' });
  await s.click(s.page.getByRole('menuitem', { name: /New subtask/ }), 1.4, 'start');
  // the entry row opens under the task's subtasks: the three levels and the typing, close enough to read
  await s.zoom([title(s.page, 'Before moving day'), title(s.page, 'Wrap the glasses')], 1.4, {
    within: main(s.page),
  });
  await s.type('Label the boxes');
  await s.press('Enter');
  await s.restPointer();
  await s.ring(title(s.page, 'Label the boxes'));
}

/** All tasks, narrowed by a filter typed in the quick filter, zoomed while it is typed. */
async function filter(s: Stage) {
  await s.hideToast();
  await s.ring(null);
  await s.zoom(null, 1);
  await s.click(sidebar(s.page, 'All tasks'), 0.4, 'start');
  await s.click(header(s.page).getByRole('button', { name: 'Quick filter', exact: true }), 1.2);
  await s.zoom(bar(s.page), 1.6, { within: main(s.page) });
  await s.type(FILTER, PACING.typeCps * 1.25);
  await bar(s.page)
    .getByText(/ shown/)
    .waitFor();
  await wait(s.page, PACING.hold); // the shorter list seen before the zoom out
  await s.zoom(null, 1);
}

/** The editor's left column up to the view's name: its label and the field, no word cut at the edge. */
async function nameArea(editor: Locator, name: Locator) {
  const form = await editor.boundingBox();
  const field = await name.boundingBox();
  if (!form || !field) throw new Error('the view editor isn’t on screen');
  return { x: form.x, y: field.y - 60, width: field.x + field.width - form.x + 24, height: field.height + 100 };
}

/** The filter saved as a view, named, and ringed in the sidebar. */
async function save(s: Stage) {
  await s.click(bar(s.page).getByRole('button', { name: 'Save as view' }), 0.4);
  const editor = s.page.getByRole('form', { name: 'New view' });
  const name = editor.getByRole('textbox', { name: 'View name' });
  await s.click(name, 1.0);
  // cleared, then zoomed inside the editor, so the zoom shows the name being typed, not the long default
  await s.press('Mod+A');
  await s.press('Backspace');
  await s.restPointer(); // not over the name while it is typed close up
  await s.zoom(await nameArea(editor, name), 1.5, { within: editor });
  await s.type(VIEW_NAME);
  await s.zoom(null, 1);
  // below the editor's fold: scrolled to as a person would, then clicked
  const button = editor.getByRole('button', { name: 'Save view' });
  await button.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await wait(s.page, 0.8);
  await s.click(button);
  await s.restPointer();
  // "New view" beside the ring would split the eye: hidden once it has come
  await s.page.getByRole('status', { name: 'Notifications' }).locator('.toast').waitFor();
  await s.hideToast();
  await s.ring(sidebar(s.page, VIEW_NAME));
}

/** The assistant asked to add a task: the new row ringed the moment it arrives, while Claude is still answering. */
const ask = (assistant: Asking) => async (s: Stage) => {
  await s.hideToast();
  await s.ring(null);
  await asked(assistant, s, 'add', async () => {
    await row(s.page, ADDED).waitFor({ timeout: 60_000 });
    await s.ring(title(s.page, ADDED));
  });
};

/**
 * The assistant asked to undo it: the ring on the row until the request is sent, then gone (the agent removes the row
 * faster than a ring fades, and a ring left behind sat on the row that moved up into its place).
 */
const undo = (assistant: Asking) => async (s: Stage) => {
  await asked(assistant, s, 'undo', async () => {
    await s.ring(null);
    await row(s.page, ADDED).waitFor({ state: 'detached', timeout: 60_000 });
  });
};

/** The beats, the assistant's requests sent through `assistant`. */
export function socialBeats(assistant: Asking): readonly BeatScript[] {
  const beats: BeatScript[] = [
    // the hook: the Move house view, still, under the name and the hook's line, from the first frame
    { id: 'open', kind: 'opening', lines: [], minSec: OPENING_SEC },
    { id: 'quick', kind: 'voice', lines: ['Type a task the way you’d say it.'], act: quickEntry },
    { id: 'nest', kind: 'voice', lines: ['Break any task down, as deep as you need.'], act: nest },
    { id: 'filter', kind: 'voice', lines: ['Filter with a small query language.'], act: filter },
    { id: 'save', kind: 'voice', lines: ['Keep it as a view in your sidebar.'], act: save },
    { id: 'ask', kind: 'voice', lines: ['Your own AI assistant can change it too, over MCP.'], act: ask(assistant) },
    { id: 'undo', kind: 'voice', lines: ['It can undo its own changes.'], act: undo(assistant) },
  ];
  return SITE === null
    ? beats
    : [...beats, { id: 'end', kind: 'end', lines: ['Open it in your browser. Nothing to sign up for.'] }];
}
