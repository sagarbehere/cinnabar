// [UI-104] ADR 204 decision 20: what a step that moved a series says, by how it moved it (`SeriesStep`): completed,
// skipped, a repeat set, removed. Dates are filter's day text as of the words' clock (`dayText`), as every toast's are.
import { builtinName, formatDayDate, type IsoDate } from '@cinnabar/filter';
import { plural } from '../plural';
import { ANCHOR_FIELD } from '../recurrence';
import { quotedTitle } from '../title-text';
import type { Completion } from '../tx';
import type { Skipped } from '../operations/repeats';
import { phraseForAll } from '../repeat-plan';
import { repeatsText } from '../repeat-phrase';
import type { SeriesStep } from './registry';
import { completedText } from './task-words';
import { dropChangesText } from './change-words';
import type { CommandToast, ToastWords } from './toast-words';

const dayText = (words: ToastWords, date: IsoDate): string => formatDayDate(date, words.clock.today());

/** [UI-104] What a completed series' toast adds: its next date (and those passed over), its last, or the date it lacks. */
function completedSuffix(c: Completion, words: ToastWords): string {
  if (c.outcome === 'advanced') return ` · next ${dayText(words, c.next)}${c.skipped ? ` (${c.skipped} skipped)` : ''}`;
  if (c.outcome === 'ended') return ' · that was the last one';
  if (c.outcome === 'inert')
    return ` · no ${builtinName(ANCHOR_FIELD[c.anchor]).toLowerCase()} of its own to repeat from`;
  return '';
}

/**
 * [UI-104] A completion. One task: "Completed “Water plants” · next Wed 18 Nov", with the subtasks completed with it
 * ("and 4 subtasks"); several: "Completed 3 tasks · 2 repeat".
 */
function completedToast(e: Extract<SeriesStep, { step: 'completed' }>, words: ToastWords): string {
  const [only] = e.asked;
  const repeating = e.asked.filter((c) => c.outcome === 'advanced').length;
  const after = only && e.asked.length === 1 ? completedSuffix(only, words) : repeating ? ` · ${repeating} repeat` : '';
  return `${completedText(e.asked, e.others.length, words.titleOf, e.kind)}${after}`; // R-417: the label's words, then the series
}

/** [UI-104] A skip. One: "Skipped “Water plants” · next Wed 18 Nov", or its last; several: "Skipped 3 tasks · 1 no longer repeats". */
function skippedToast(skipped: readonly Skipped[], words: ToastWords): string {
  const [only] = skipped;
  if (only && skipped.length === 1) {
    return only.outcome === 'ended'
      ? `${quotedTitle(only.title)}: that was the last one; it no longer repeats`
      : `Skipped ${quotedTitle(only.title)} · next ${dayText(words, only.next)}`;
  }
  const ended = skipped.filter((s) => s.outcome === 'ended').length;
  return `Skipped ${plural(skipped.length, 'task', 'tasks')}${ended ? ` · ${plural(ended, 'no longer repeats', 'no longer repeat')}` : ''}`;
}

/**
 * [UI-104] A repeat set. One: "Repeats every Mon · Do date Mon 16 Nov" ("· Do date → …" when moved, ADR 229); several: "3 tasks repeat every Mon"
 * (" · 2 dates moved", " · 1 already did"); every task already so: "Already repeats every Mon", with no Undo.
 */
function setToast(e: Extract<SeriesStep, { step: 'set' }>, words: ToastWords): CommandToast {
  const written = e.set.filter((s) => s.outcome === 'set');
  const [only] = e.set;
  const all = phraseForAll(
    e.set.map((s) => s.phrase),
    e.typed,
  );
  const phrase = all.eachOwnDay ? `${all.phrase}, each on its own day` : all.phrase;
  if (!written.length)
    return {
      message:
        only && e.set.length === 1
          ? `Already repeats ${phrase}`
          : `${plural(e.set.length, 'task', 'tasks')} already repeat ${phrase}`,
      undo: false,
    };
  if (only?.outcome === 'set' && e.set.length === 1) {
    // ADR 229 decision 1, as amended: a date moved or given is worded as every change is, "Do date → Mon 16 Nov"; one
    // kept, its field by the same name, "Do date Sun 15 Nov"
    const field = ANCHOR_FIELD[only.anchor];
    const date =
      only.moved || only.given
        ? dropChangesText([{ field, action: 'set', value: only.date }], words)
        : `${words.nameOf(field)} ${dayText(words, only.date)}`;
    return { message: `${repeatsText(phrase)} · ${date}`, undo: true };
  }
  const moved = written.filter((s) => s.outcome === 'set' && s.moved).length;
  const already = e.set.length - written.length;
  const tail = `${moved ? ` · ${plural(moved, 'date', 'dates')} moved` : ''}${already ? ` · ${already} already did` : ''}`;
  return { message: `${plural(e.set.length, 'task', 'tasks')} repeat ${phrase}${tail}`, undo: true };
}

/**
 * [UI-104] A done occurrence reopened: "Reopened “Water plants” · it still repeats · next Wed 18 Nov", its series' date;
 * several, "Reopened 3 tasks · 2 still repeat".
 */
function reopenedToast(e: Extract<SeriesStep, { step: 'reopened' }>, words: ToastWords): string {
  const series = e.reopened.flatMap((r) => (r.series ? [r.series] : []));
  const [only] = series;
  if (only && e.reopened.length === 1)
    return `${e.label} · it still repeats${only.next ? ` · next ${dayText(words, only.next)}` : ''}`;
  return `${e.label} · ${series.length} still ${series.length === 1 ? 'repeats' : 'repeat'}`;
}

/** [UI-104] A series deleted: "Deleted “Water plants” · it no longer repeats"; several, "Deleted 3 tasks · 2 no longer repeat". */
const deletedToast = (e: Extract<SeriesStep, { step: 'deleted' }>): string =>
  `${e.label} · ${e.deleted === 1 ? 'it no longer repeats' : plural(e.repeating, 'no longer repeats', 'no longer repeat')}`;

/** [UI-104] The toast of a step that moved a series. */
export function seriesToast(e: SeriesStep, words: ToastWords): CommandToast {
  switch (e.step) {
    case 'completed':
      return { message: completedToast(e, words), undo: true };
    case 'skipped':
      return { message: skippedToast(e.skipped, words), undo: true };
    case 'set':
      return setToast(e, words);
    case 'reopened':
      return { message: reopenedToast(e, words), undo: true };
    case 'deleted':
      return { message: deletedToast(e), undo: true };
    case 'removed': {
      const [only] = e.removed;
      return {
        message:
          only && e.removed.length === 1
            ? `Removed the repeat of ${quotedTitle(only.title)}`
            : `Removed ${plural(e.removed.length, 'repeat', 'repeats')}`,
        undo: true,
      };
    }
  }
}
