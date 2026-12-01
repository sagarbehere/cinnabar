// [UI-23] Setting sync up and joining an account (ADR 139, ADR 140): the words the dialog shows, a typed phrase
// in the form Evolu reads, and how many tasks this device holds. [UI-80] The text an *Add a device* code holds (ADR 146). Whether words are a phrase is Evolu's (storage).
import { APP_DISPLAY_NAME } from './app-info';
import { type CoreContext, CoreError } from './context';
import { notDeleted, taskIs } from './lifecycle';
import { statusIs } from './status';
import { plural, pluralForm } from './plural';
import { relayProblem } from './relay';

/** [UI-23] ADR 139 decision 4: shown with the phrase when sync is set up. */
export const PHRASE_WARNING =
  'This phrase is the only way back to your data. Lose every device and the phrase, and nobody can recover it. Write it down and keep it somewhere safe.';

/** [UI-23] ADR 139 decision 5: the empty list's line; `link` opens the sync dialog. */
export const JOIN_HINT = {
  before: `Already use ${APP_DISPLAY_NAME} on another device? Join that account from `,
  link: 'Settings → Sync',
  after: '.',
} as const;

/** [UI-23] The toast after *Copy*. */
export const PHRASE_COPIED = 'Recovery phrase copied.';
/** [UI-80] ADR 149: after Add a device's *Copy*. */
export const JOIN_TEXT_COPIED = 'Copied: paste it into Join on the other device.';

/** [UI-23] Why typed words can't be joined. */
const NOT_A_PHRASE = 'That isn’t a recovery phrase: type its words as the other device shows them.';
const SAME_ACCOUNT = 'This device already uses that account.';

/** [UI-23] A typed phrase as kept: lower case, one space between words, whatever was typed around them. */
export const normalizePhrase = (text: string): string => text.trim().toLowerCase().split(/\s+/).join(' ');

/** [UI-80] ADR 146: what an *Add a device* code holds, before its query. */
const JOIN_TEXT = 'cinnabar-join:1?';

/** [UI-80] The text an *Add a device* code holds: this account's phrase and this device's relay (ADR 146 decision 3). */
export const joinText = (phrase: string, relay: string): string =>
  `${JOIN_TEXT}${new URLSearchParams({ relay, phrase: normalizePhrase(phrase) }).toString()}`;

/** [UI-80] The phrase and relay an *Add a device* code's text holds, or null for any other text. */
export function readJoinText(text: string): { phrase: string; relay: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(JOIN_TEXT)) return null;
  const query = new URLSearchParams(trimmed.slice(JOIN_TEXT.length));
  const phrase = query.get('phrase');
  const relay = query.get('relay');
  return phrase && relay ? { phrase, relay } : null;
}

/** [UI-23] Under Join's fields: where a copied code goes (the owner, 2026-11-02). */
export const JOIN_PASTE_NOTE =
  'Paste the text copied from Add a device into either field, or type the words and the relay.';
/** [UI-23] Join's phrase field, empty. */
export const JOIN_PHRASE_PLACEHOLDER = 'Its words, or the copied text';

/**
 * [UI-23] The two Join fields after one of them changed (`edited`): an *Add a device* code's text in either is split, its
 * words into the phrase and its relay into the relay, so the page shows what *Join* will use; anything else stays as typed.
 */
export function joinFields(
  fields: { phrase: string; relay: string },
  edited: 'phrase' | 'relay',
): { phrase: string; relay: string } {
  const read = readJoinText(fields[edited]);
  return read ?? fields;
}

/** [UI-23] ADR 171: the words beside the camera's picture while Join's scanner looks for a code. */
export const SCAN_HINT = 'Point the camera at the code on your other device: Settings → Sync → Add a device.';

/** [UI-23] ADR 171: when the scanner's read fails (its decoder didn't load or threw) though the camera worked; the fields stay (R-231). */
export const SCAN_FAILED = 'The scanner couldn’t start. Try again, or paste the text or type the words.';

/** [UI-23] ADR 171: when the scanner can't have the camera (refused, none, or the browser's error); the fields stay. */
export const SCAN_UNAVAILABLE =
  'The camera isn’t available here. Allow it in this device’s settings, or paste the text or type the words.';

/**
 * [UI-23] What joining opens, or why it can't (a `CoreError` with the reason): the typed phrase in its kept form,
 * which `isPhrase` (Evolu's check, in storage) accepts and which isn't this device's own account (`current`),
 * and a relay `relayProblem` accepts. Checked before anything is opened or kept. [UI-80] An *Add a device* code's
 * text in the phrase field brings its own relay, in place of the relay field's.
 */
export function joinPlan(
  typed: { phrase: string; relay: string; current: string },
  isPhrase: (phrase: string) => boolean,
): { phrase: string; relay: string } {
  const o = { ...typed, ...readJoinText(typed.phrase) };
  const phrase = normalizePhrase(o.phrase);
  if (!isPhrase(phrase)) throw new CoreError(NOT_A_PHRASE);
  if (phrase === normalizePhrase(o.current)) throw new CoreError(SAME_ACCOUNT);
  const problem = relayProblem(o.relay);
  if (problem) throw new CoreError(problem);
  return { phrase, relay: o.relay.trim() };
}

/** [UI-23] ADR 139 decision 3: the tasks joining would replace, in the list or the Trash (what an export carries). */
export async function heldTaskCount(ctx: CoreContext): Promise<number> {
  const [row] = await ctx.storage.query<{ n: number }>({
    sql: `SELECT count(*) AS n FROM task WHERE NOT (${taskIs('gone')})`,
    params: [],
  });
  return Number(row?.n ?? 0);
}

/** [UI-113] ADR 243 decision 13: the account's size for the diagnostic log: its live tasks, how many done, its views. */
export async function accountSize(ctx: CoreContext): Promise<{ tasks: number; done: number; views: number }> {
  const live = taskIs('live');
  const [row] = await ctx.storage.query<{ tasks: number; done: number; views: number }>({
    sql: `SELECT (SELECT count(*) FROM task WHERE ${live}) AS tasks,
      (SELECT count(*) FROM task WHERE ${live} AND ${statusIs('done')}) AS done,
      (SELECT count(*) FROM view WHERE ${notDeleted()}) AS views`,
    params: [],
  });
  return { tasks: Number(row?.tasks ?? 0), done: Number(row?.done ?? 0), views: Number(row?.views ?? 0) };
}

/** [UI-23] What the join page says on a device that holds tasks. */
export const joinReplacesText = (tasks: number): string =>
  `This device holds ${plural(tasks, 'task', 'tasks')}. Joining replaces ${pluralForm(tasks, 'it', 'them')} with that account’s. Export ${pluralForm(tasks, 'it', 'them')} first to keep a copy.`;

/** [UI-80] *Add a device*'s first page (ADR 146 decision 1). */
export const ADD_DEVICE_WARNING =
  'The code holds this account’s recovery phrase: anyone who scans it can read and change all your data. Show it only to your own device, where no one else can see the screen.';

/** [UI-80] Under the code: the other way, with this device's relay. */
export const addDeviceTypeText = (relay: string): string =>
  `Or type the recovery phrase on the other device, with the relay ${relay}.`;
