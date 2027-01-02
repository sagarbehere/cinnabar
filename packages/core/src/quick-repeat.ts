// [CMD-60] A repeat typed in quick entry (ADR 204 decision 19): a repeat phrase ([CMD-59]) at the start or the end of the text or after
// `/repeat`, with the time of the date it repeats at its end ("every mon 5pm"). Only recognised here: the rule is worked out
// when the task is made, over the dates it will have (`repeatPlan`, decision 9).
import { endsInFiller, isTimeAlone, parseDateTimeInput } from './dates';
import type { NewRepeat } from './repeat-plan';
import { parseRepeat } from './repeat-phrase';
import { DEFAULT_WORKDAYS } from './repeat-rule';
import {
  REPEAT_FIELD,
  scan,
  tokenAt,
  tryLengths,
  type Piece,
  type Read,
  type ReadAt,
  type Scan,
  words,
} from './quick-scan';

/** The most words a repeat piece takes, its time included ("every 2 weeks on mon, wed and fri after done until 31 dec 2026 from due at 5 p.m."). */
export const REPEAT_WORDS = 30;
/** The most words a time at a repeat's end takes: `5pm`, `at 9:30`, `5 p.m.`, `at 5 p.m.`. */
const TIME_WORDS = 3;

/**
 * Whether `phrase` reads as a repeat: recognised against today, as the day it would take is only known when the task is made.
 * Whether it reads doesn't depend on which days are workdays, so the default stands in; the rule is made with the account's
 * ([DATA-62]) when the task is (`repeatPlan`).
 */
const reads = (s: Scan, phrase: string) =>
  parseRepeat(phrase, {
    today: s.ctx.today,
    weekStart: s.ctx.weekStart,
    workdays: DEFAULT_WORKDAYS,
    day: s.ctx.today,
  }) !== undefined;

/** The text of tokens [i, j), commas inside it kept ("mon, wed and fri"), without the last one's full stop or comma. */
const textOf = (s: Scan, i: number, j: number) =>
  s.text.slice(tokenAt(s, i).start, tokenAt(s, j - 1).wordEnd).replace(/\s+/g, ' ');

/**
 * [CMD-60] The repeat in tokens [i, j): the phrase whole, or the phrase before a time at its end (a time [CMD-38] reads:
 * `5pm`, `at 9:30`, never a bare hour); `every` put in front when `/repeat` leaves it out.
 */
function repeatIn(s: Scan, i: number, j: number): NewRepeat | undefined {
  const lead = tokenAt(s, i).word === 'every' ? '' : 'every ';
  const whole = lead + textOf(s, i, j);
  if (reads(s, whole)) return { phrase: whole, time: null };
  for (let n = 1; n <= TIME_WORDS && j - n > i; n++) {
    const time = parseDateTimeInput(
      s.tokens
        .slice(j - n, j)
        .map((t) => t.word)
        .join(' '),
      s.ctx.today,
      s.ctx.weekStart,
    );
    const phrase = lead + textOf(s, i, j - n);
    if (time && isTimeAlone(time) && reads(s, phrase)) return { phrase, time: time.time };
  }
  return undefined;
}

/** [CMD-60] A repeat piece from token i, starting with `every`, ending exactly at `stop`. */
export function repeatPiece(s: Scan, i: number, stop: number): Piece | undefined {
  if (s.ctx.noRepeat || tokenAt(s, i).word !== 'every' || stop - i > REPEAT_WORDS) return undefined;
  const value = repeatIn(s, i, stop);
  return value && { i, j: stop, field: REPEAT_FIELD, value, counts: true };
}

/** [CMD-37] [CMD-60] A repeat read forward, `/repeat`'s value or one at the start of the text: the longest phrase from `at.i` that reads, `every` optional. */
export const readRepeatValue = (s: Scan, at: ReadAt): Read | undefined =>
  tryLengths(at, REPEAT_WORDS, (n) => {
    const phrase = words(s, at.i, at.i + n);
    if (endsInFiller(phrase) && !phrase.endsWith(' from due')) return undefined; // [CMD-39] "every mon 5pm at the gym": "at" is the title's
    return repeatIn(s, at.i, at.i + n);
  });

/**
 * [CMD-60] [AGENT-10] A repeat phrase on its own ("every week", "mon 9am"), read whole as `/repeat`'s value is: the phrase,
 * with a time at its end; undefined when the whole of it isn't one.
 */
export function readRepeatPhrase(phrase: string, o: { today: string; weekStart: number }): NewRepeat | undefined {
  const s = scan(phrase, { properties: [], today: o.today, weekStart: o.weekStart });
  return s.tokens.length && s.tokens.length <= REPEAT_WORDS ? repeatIn(s, 0, s.tokens.length) : undefined;
}
