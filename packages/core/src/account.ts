// [UI-23] Setting sync up and joining an account (ADR 139, ADR 140): the words the dialog shows, a typed phrase
// in the form Evolu reads, and how many tasks this device holds. Whether words are a phrase is Evolu's (storage).
import { APP_DISPLAY_NAME } from './app-info';
import { type CoreContext, CoreError } from './context';
import { taskIs } from './lifecycle';
import { plural, pluralForm } from './plural';
import { relayProblem } from './relay';

/** [UI-23] ADR 139 decision 4: shown with the phrase when sync is set up. */
export const PHRASE_WARNING = 'This phrase is the only way back to your data. Lose every device and the phrase, and nobody can recover it. Write it down and keep it somewhere safe.';

/** [UI-23] ADR 139 decision 5: the empty list's line; `link` opens the sync dialog. */
export const JOIN_HINT = { before: `Already use ${APP_DISPLAY_NAME} on another device? Join that account from `, link: 'Settings → Sync', after: '.' } as const;

/** [UI-23] The toast after *Copy*. */
export const PHRASE_COPIED = 'Recovery phrase copied.';

/** [UI-23] Why typed words can't be joined. */
const NOT_A_PHRASE = 'That isn’t a recovery phrase: type its words as the other device shows them.';
const SAME_ACCOUNT = 'This device already uses that account.';

/** [UI-23] A typed phrase as kept: lower case, one space between words, whatever was typed around them. */
export const normalizePhrase = (text: string): string => text.trim().toLowerCase().split(/\s+/).join(' ');

/**
 * [UI-23] What joining opens, or why it can't (a `CoreError` with the reason): the typed phrase in its kept form,
 * which `isPhrase` (Evolu's check, in storage) accepts and which isn't this device's own account (`current`),
 * and a relay `relayProblem` accepts. Checked before anything is opened or kept.
 */
export function joinPlan(o: { phrase: string; relay: string; current: string }, isPhrase: (phrase: string) => boolean): { phrase: string; relay: string } {
  const phrase = normalizePhrase(o.phrase);
  if (!isPhrase(phrase)) throw new CoreError(NOT_A_PHRASE);
  if (phrase === normalizePhrase(o.current)) throw new CoreError(SAME_ACCOUNT);
  const problem = relayProblem(o.relay);
  if (problem) throw new CoreError(problem);
  return { phrase, relay: o.relay.trim() };
}

/** [UI-23] ADR 139 decision 3: the tasks joining would replace, in the list or the Trash (what an export carries). */
export async function heldTaskCount(ctx: Pick<CoreContext, 'storage'>): Promise<number> {
  const [row] = await ctx.storage.query<{ n: number }>({ sql: `SELECT count(*) AS n FROM task WHERE NOT (${taskIs('gone')})`, params: [] });
  return Number(row?.n ?? 0);
}

/** [UI-23] What the join page says on a device that holds tasks. */
export const joinReplacesText = (tasks: number): string =>
  `This device holds ${plural(tasks, 'task', 'tasks')}. Joining replaces ${pluralForm(tasks, 'it', 'them')} with that account’s. Export ${pluralForm(tasks, 'it', 'them')} first to keep a copy.`;
