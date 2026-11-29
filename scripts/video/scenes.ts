/**
 * The quickstart's script, version 5 (the owner's notes and the render reviews' findings,
 * under docs/video.md's rules): each beat's sentences, written as their captions read (the voice's text derived,
 * words.ts), and what happens on screen, timed to the words; the on-screen labels; and the cut order that shortens it
 * when it runs past its limit. Chapters 1–4 are shown by mouse; the keyboard is chapter 5, where the key badges are.
 * Where the app differs from the notes, the comment says how and why.
 */
import type { Locator, Page } from '@playwright/test';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { projectLinks } from '../lib/build-info';
import { siteHost } from './cards';
import { PACING } from './pacing';
import type { BeatScript } from './record';
import type { Rect } from './zoom';

const NAME = APP_DISPLAY_NAME;
/** The project's website as written (cinnabar.app); a fork that names none has no end card's call to action. */
const WEBSITE = projectLinks().website;
const SITE = WEBSITE === null ? null : siteHost(WEBSITE);

/** The words over the opening. */
export const TAGLINE = 'Everything to do. Nothing to give up.';
/** The end card's line and call to action: no platforms, which date a video (docs/video.md, "Structure"). */
export const END_CARD = {
  line: 'Free on all your devices',
  action: TAGLINE, // the opening title's words again, closing the video where it began (the owner, 2026-11-29)
};

/** On-screen chips that appear as a word of their beat is spoken (beat `values`). */
export const CHIPS: readonly { beat: string; word: string; text: string }[] = [
  { beat: 'values', word: 'private', text: 'Private' },
  { beat: 'values', word: 'open', text: 'Open source' },
  { beat: 'values', word: 'offline', text: 'Works offline' },
  { beat: 'values', word: 'encrypted', text: 'Encrypted sync' },
];

/** The beat from which key presses get their badge: the keyboard's chapter (the chapters before it are by mouse). */
export const BADGES_FROM = 'c5';

/** The beats the poster is taken from, first kept first: the quick-entry line with its preview ringed (no ring inside the line). */
export const POSTER_BEATS = ['preview', 'parts'] as const;

const sidebar = (page: Page, view: string) =>
  page.getByRole('navigation').getByRole('button', { name: new RegExp(`^${view}`) });
const row = (page: Page, title: string) => page.getByRole('treeitem', { name: new RegExp(`Complete ${title}`) });
const title = (page: Page, text: string) => row(page, text).getByText(text, { exact: true }).last();
/** The main column: zooms stay inside it, so no sliver of the sidebar shows at the edge. */
const main = (page: Page) => page.getByRole('main');
/** The header's "+ New task" ([UI-96]): the first of the two, the list's own entry row being the other. */
const newTask = (page: Page) => main(page).getByRole('button', { name: 'New task', exact: true }).first();
/** Of the elements `of` matches, the one nearest `to` up and down (the entry's own tag, not a row's chip or the line below's). */
async function nearest(of: Locator, to: Locator): Promise<Locator> {
  const target = await to.boundingBox();
  if (!target) throw new Error(`nothing at ${String(to)}`);
  const boxes = await Promise.all((await of.all()).map(async (l) => ({ l, box: await l.boundingBox() })));
  const seen = boxes.filter((b) => b.box !== null && b.box.width > 0);
  const dy = (b: (typeof seen)[number]) => Math.abs((b.box as Rect).y - target.y);
  const best = seen.sort((a, b) => dy(a) - dy(b))[0];
  if (!best) throw new Error(`nothing matches ${String(of)}`);
  return best.l;
}
const pane = (page: Page) => page.getByRole('complementary', { name: 'Task details' });

/**
 * The task beat `type` types. "tomorrow" files it under Upcoming the moment Enter is pressed, and the row says so ("→
 * Upcoming · Thu 3 Dec") while its ring counts down ([UI-17], 5 s), which sets up the views. The space after the tag
 * closes the tag list.
 */
const TYPED_TASK = 'Call the plumber tomorrow 5pm #calls ';

/**
 * A chapter beat: still (docs/video.md): the toast and the ring on screen faded (none carried into the next chapter),
 * the zoom back out, and its act if any.
 */
const chapter = (id: string, label: string, act?: NonNullable<BeatScript['act']>): BeatScript => ({
  id,
  kind: 'chapter',
  lines: [],
  chapter: label,
  act: async (s) => {
    await s.hideToast();
    await s.ring(null);
    await s.zoom(null, 1);
    await act?.(s);
  },
});

export const BEATS: readonly BeatScript[] = [
  // The hook: the app's window, still, under the title; the claims' chips gather on their words (zooms only where text
  // is too small to read otherwise, the owner, 2026-11-29)
  { id: 'open', kind: 'opening', lines: [] },
  {
    id: 'meet',
    kind: 'voice',
    // "real depth", not "powerful enough for every project": Cinnabar isn't project management (the owner, 2026-11-29)
    lines: [`Meet ${NAME}.`, 'A fast to-do app with real depth under the hood.'],
  },
  {
    id: 'values',
    kind: 'voice',
    // two even halves, not "And private by design." after a pause, which sounded like an afterthought (the owner)
    lines: ['It’s private by design, and open source.', 'It works offline, and syncs end-to-end encrypted.'],
  },
  {
    id: 'start',
    kind: 'voice',
    // the no-account point first, then the hand-over to the first click (the owner, 2026-11-29: "Open it, and start" said nothing)
    lines: ['There’s no account to create.', 'Your first task is one click away.'],
  },
  {
    id: 'how',
    kind: 'voice',
    lines: ['Here’s how it works.'],
    act: async (s) => s.point(newTask(s.page), s.word('works'), 'after'),
  },
  chapter('c1', '1 · Add a task'),
  {
    id: 'type',
    kind: 'voice',
    lines: [
      {
        text: 'Click New task, and type it the way you’d say it.',
        say: 'Click New task, and type it, the way you’d say it.',
      },
    ],
    act: async (s) => {
      await s.click(newTask(s.page), s.word('Click'), 'middle');
      // the entry row opens at the list's end, under Water the plants: its rows, and room on the right for the text
      const box = await title(s.page, 'Water the plants').boundingBox();
      if (!box) throw new Error('no “Water the plants” row to zoom onto');
      await s.zoom({ x: box.x - 40, y: box.y - 90, width: 540, height: 230 }, 1.6, { within: main(s.page) });
      await s.until(s.sentenceEnd(0) + 0.2); // said, then shown
      await s.type(TYPED_TASK);
    },
  },
  {
    id: 'parts',
    kind: 'voice',
    lines: [`${NAME} picks out the date, the time, and the tag.`],
    act: async (s) => {
      const typed = s.page.getByText('tomorrow 5pm', { exact: true }).first();
      await s.ring(typed, s.word('date'));
      await s.ring(await nearest(s.page.getByText('#calls', { exact: true }), typed), s.word('tag')); // the typed one
    },
  },
  {
    id: 'preview',
    kind: 'voice',
    lines: ['The line below shows exactly what you’ll get.'],
    act: async (s) => {
      await s.ring(s.page.getByText(/^Creates/), s.word('line')); // its words: the element runs to the window's edge
    },
  },
  {
    id: 'enter',
    kind: 'voice',
    // "shows in", not "moves to": a task has no one home; Upcoming is the first view in the sidebar that shows it ([UI-42])
    lines: ['Press Enter.', 'It’s for tomorrow, so it shows in Upcoming.'],
    act: async (s) => {
      await s.ring(null);
      await s.press('Enter', s.word('Enter'));
      // "New task …" shows for a moment before the row's own "→ Upcoming" says it all: not carried beside the captions
      await s.page.getByRole('status', { name: 'Notifications' }).locator('.toast').waitFor();
      await s.hideToast();
      // the camera on the new row, from its circle to its countdown ring at the row's end ([UI-17]), all of it in frame
      // while the ring counts down and the line plays, until the row leaves (the owner's v4 decision 5: the ring is the
      // point; a frame that leaves it out shows nothing counting)
      const it = row(s.page, 'Call the plumber');
      const marker = it.getByText(/Upcoming/);
      const ring = it.locator('svg.countdown');
      await s.zoom([it.getByRole('checkbox'), marker, ring], 1.7, { spotlight: true, within: main(s.page) });
      await s.point(marker, s.word('shows'), 'below');
      await it.waitFor({ state: 'hidden', timeout: 15_000 });
      await s.zoom(null, 1);
    },
  },
  {
    id: 'upcoming',
    kind: 'voice',
    lines: ['Upcoming shows what’s ahead, day by day.', 'There’s our plumber.'],
    act: async (s) => {
      await s.click(sidebar(s.page, 'Upcoming'), s.word('Upcoming'), 'start');
      await s.ring(title(s.page, 'Call the plumber'), s.word('plumber'));
    },
  },
  chapter('c2', '2 · Break it down'),
  {
    id: 'nest',
    kind: 'voice',
    // the app's words: a task and its subtasks, not "a big task" and "smaller ones" (the owner, 2026-11-29)
    lines: ['Back to Today.', 'A task can have subtasks.'],
    act: async (s) => {
      await s.click(sidebar(s.page, 'Today'), s.word('Today'), 'start');
      await s.point(title(s.page, 'Launch the newsletter'), s.word('task'), 'after');
      await s.point(title(s.page, 'Write the first issue'), s.word('subtasks'), 'after');
    },
  },
  {
    id: 'step',
    kind: 'voice',
    lines: [
      // "subtask", the app's word: everything in Cinnabar is a task (the owner, 2026-11-29: no "step")
      'Right-click a task to add a subtask under it.',
      { text: 'Type it and press Enter.', say: 'Type it, and press Enter.' },
    ],
    act: async (s) => {
      // the right-click unzoomed: the menu places itself by the unzoomed page, as the tag suggestions do; once it is
      // placed, the zoom carries it with the page, so its items are read
      // measured before: the open menu hides the rest of the page from the accessibility tree the locators read
      await s.click(title(s.page, 'Write the first issue'), s.word('Right'), 'after', { button: 'right' });
      await s.click(s.page.getByRole('menuitem', { name: /New subtask/ }), s.word('subtask'), 'start');
      await s.until(s.sentenceEnd(1) + 0.2);
      await s.type('Find a cover photo');
      await s.press('Enter');
    },
  },
  {
    id: 'project',
    kind: 'voice',
    lines: ['Subtasks can have subtasks of their own.'],
    act: async (s) => {
      // one ring naming the three levels as they're said (more than two things: the ring, not the pointer, whose glides
      // trail the words)
      await s.restPointer();
      await s.ring(title(s.page, 'Renovate the kitchen'), s.word('Subtasks'));
      await s.ring(title(s.page, 'Choose the tiles'), s.word('subtasks'));
      await s.ring(title(s.page, 'Get three quotes'), s.word('own'));
    },
  },
  // still but for the pointer parking by the task the next beat double-clicks on its first word, so the click isn't late
  chapter('c3', '3 · Plan', async (s) => s.point(title(s.page, 'Order the cabinets'), undefined, 'after')),
  {
    id: 'details',
    kind: 'voice',
    // the notes' "Click a task": one click selects it, a double-click opens its details ([UI-69]); the whole pane in
    // view, no zoom or ring on its dates: those aren't its only details (the owner, 2026-11-29)
    lines: ['Double-click a task to see its details.', 'Its dates, tags, notes, and your own fields.'],
    act: async (s) => {
      await s.click(title(s.page, 'Order the cabinets'), s.word('Double'), 'after', { count: 2 }); // where c3 parked it
      await s.restPointer();
      await pane(s.page).waitFor();
    },
  },
  {
    id: 'views',
    kind: 'voice',
    // any rule, not only dates: a view's filter can name a tag, a parent, a property (the owner, 2026-11-29)
    lines: ['Views gather tasks by any rule you set, like dates or tags.'],
    act: async (s) => {
      // another view closes the details ([UI-119]): Upcoming, already met, on its example
      await s.click(sidebar(s.page, 'Upcoming'), s.word('dates'), 'start');
      await s.restPointer();
    },
  },
  chapter('c4', '4 · Finish'),
  {
    id: 'tick',
    kind: 'voice',
    lines: ['Done? Click its circle to tick it off.'],
    act: async (s) => {
      // the plumber, made in chapter 1, alone under its day: only its row leaves; ticked on "tick"
      await s.click(row(s.page, 'Call the plumber').getByRole('checkbox'), s.word('tick'));
    },
  },
  {
    id: 'undo',
    kind: 'voice',
    lines: ['Undo is right there, if you change your mind.'],
    act: async (s) => {
      const undo = s.page.getByRole('status', { name: 'Notifications' }).getByRole('button', { name: 'Undo' });
      await s.point(undo, s.word('Undo'), 'below');
    },
  },
  // still: the pointer stays parked by the toast's Undo, below where the palette opens, and fades
  chapter(BADGES_FROM, '5 · Everything from the keyboard'),
  {
    id: 'palette',
    kind: 'voice',
    lines: ['Prefer the keyboard?', 'Press ⌘K on Mac, or Ctrl K on Windows and Linux.'],
    act: async (s) => {
      await s.press('Mod+K', s.word('Command'));
      const options = s.page.getByRole('option');
      await s.zoom([s.page.getByPlaceholder(/Find tasks/), options.nth(7)], 1.5, { spotlight: true });
    },
  },
  {
    id: 'jump',
    kind: 'voice',
    // commands, views, and tasks, the palette's three sections ([CMD-31]): what it types next picks a view, not a command
    lines: ['Commands, views, and tasks are a few letters away.'],
    act: async (s) => {
      const options = s.page.getByRole('option');
      await s.ring([options.nth(0), options.nth(7)], s.word('Commands')); // ringed: a pointer would highlight one
      await s.until(s.sentenceEnd(0));
      // one thing at a time: the ring and the spotlight go (the list narrows to one, and a spotlight sized for eight
      // would leave a grey block), then the typing
      await s.ring(null);
      await s.clearSpotlight();
      await s.until(s.sentenceEnd(0) + PACING.ringSec);
      await s.type('log', PACING.searchCps); // one match: Logbook ⌘6, where the plumber now is
    },
  },
  {
    id: 'go',
    kind: 'voice',
    // what the typing did, then what Enter does, so it isn't heard as "Enter opens the Logbook" (the owner, 2026-11-29)
    lines: ['For example, typing “log” finds the Logbook view.', 'Press Enter to open it.'],
    act: async (s) => {
      await s.press('Enter', s.word('Enter')); // on its word
      await s.zoom(null, 1); // the palette's zoom out: the Logbook whole, the plumber ticked at its top
    },
  },
  {
    id: 'free',
    kind: 'card',
    lines: [`${NAME} is free, on all your devices.`, 'Sync is free too, through your own relay.'],
  },
  { id: 'hosted', kind: 'card', lines: ['A hosted option is on the way.'] },
  ...(SITE === null ? [] : [{ id: 'end', kind: 'end', lines: [`Try it now at ${SITE}.`] } as const]),
];

const without = (beats: readonly BeatScript[], ids: readonly string[]) => beats.filter((b) => !ids.includes(b.id));

/**
 * The cut order: applied one by one while the video runs past its tolerated length: the preview line, then the deep
 * nesting, then the palette's jump to the Logbook (the palette itself stays).
 */
export const CUTS: readonly ((beats: readonly BeatScript[]) => readonly BeatScript[])[] = [
  (b) => without(b, ['preview']),
  (b) => without(b, ['project']),
  (b) => without(b, ['jump', 'go']),
];
