// [UI-71] Help → Creating tasks (ADR 041): quick entry, the values each kind accepts, editing in
// the row. A read-only page whose examples are all checked by creating-help.test.ts against the
// real readers, so it can't promise what the app doesn't do.
import { typeLabel } from '@cinnabar/filter';
import type { HelpSection } from './filter-help';

/** [UI-71] The live example at the top of the page, read by quick entry as the entry row would. */
export const CREATING_HELP_EXAMPLE = 'Call Mom about the insurance #calls tomorrow due next fri';

export const CREATING_HELP_INTRO =
  'Type a task’s tags, dates and properties in the same line as its title. What’s understood turns blue as you type, and a line under the row says what {keys:Enter} will create.';

/**
 * Quick entry. Each code is checked as typed after a title (`Task <code>`): it must be read in full,
 * leaving just the title. Rows without codes are prose.
 */
export const CREATING_HELP_ENTRY: HelpSection = {
  heading: 'Quick entry',
  rows: [
    { codes: ['#work', '#deep-work'], meaning: 'A tag, anywhere in the text. Several are fine.' },
    {
      codes: ['/priority P1', '/due fri', '/someday'],
      meaning: 'Any field by name, anywhere. Type `/` for the list of fields, then their values.',
    },
    {
      codes: ['tomorrow', 'next fri'],
      meaning: 'At the start or the end: a date is the do date (“tomorrow buy milk”). In the middle it’s title text.',
    },
    { codes: ['due oct 5', 'deadline in 3 days'], meaning: 'At the start or the end: the due date and the deadline.' },
    {
      codes: ['priority P2', 'estimate 1 hour', 'waiting on Ravi'],
      meaning: 'At the end: a property, by its full name.',
    },
    {
      // arch-exception(builtin-field-list): Help's example text, typed by people, not a list of fields
      codes: ['tag home', 'someday', 'inbox'],
      meaning: 'At the end: a tag, Someday, the Inbox. Words at the end suit dictation; a period is ignored.',
    },
    {
      codes: [],
      meaning:
        'Click a blue part to keep it as plain text (“Friday drinks”). {keys:Backspace} right after it does the same. A month alone at the start (“May rent”) is already plain text.',
    },
    {
      codes: ['tomorrow 5pm', 'due fri 9:30am'],
      meaning: 'A time right after a date is its time, written with am/pm or a colon.',
    },
    {
      codes: ['every mon', 'every weekday 9:30am', 'every month on the 1st from due', '/repeat 2 weeks on tue'],
      meaning:
        'At the start or the end, or after `/repeat`: a repeat. A time after it is the time it repeats at; the date moves to its first day, and the line under the row says so.',
    }, // [CMD-60]
  ],
};

/**
 * In a view ([CMD-10], [DROP-06], [DROP-12]): prose. The filter in backticks is checked by the test;
 * the editor's words in quotes are checked against the view editor's labels (ui editor.test.ts).
 */
export const CREATING_HELP_VIEW: HelpSection = {
  heading: 'In a view',
  rows: [
    {
      codes: [],
      meaning:
        'A task created in a view gets what the view needs to show it: in Today, today’s do date; in a view whose filter is `#work & priority = P1`, the tag and the priority.',
    },
    {
      codes: [],
      meaning:
        'A view can fill in more for its new tasks: Edit view… → “When a task is added or dropped here” → “+\u00a0Add rule”. Choose “set if empty” to make a rule work like a default.',
    },
    {
      codes: [],
      meaning:
        'The same rules apply when you drag a task onto the view, or send it there with Move to…; what you type wins over them.',
    },
  ],
};

/** What a kind of value is checked as: the reader its examples go through. */
export type ValueKind = 'date' | 'duration' | 'number' | 'select' | 'text' | 'boolean' | 'tag';

/** One row of the Values table. Codes in backticks are examples: in `works` they must be accepted, in `doesnt` rejected. */
export interface ValueHelpRow {
  kind: ValueKind;
  label: string;
  works: string;
  doesnt: string;
}

export const CREATING_HELP_VALUES: readonly ValueHelpRow[] = [
  {
    kind: 'date',
    label: typeLabel('date'),
    works:
      '`today` · `tmrw` · `fri` · `next fri` · `oct 5` · `5 oct` · `in 3 days` · `day after tomorrow` · `last fri` · `2026-10-05`',
    doesnt:
      'A time alone (`5pm`) or a bare hour (`at 4`); a repeat (`every monday`) is no date: it goes at the start or the end, or after `/repeat`. A weekday means the next one.',
  },
  {
    kind: 'duration',
    label: typeLabel('duration'),
    works: '`15m` · `90` · `1h 30m` · `45 min` · `1 hour 30 minutes`',
    doesnt: 'Days (`2 days`), decimals (`1.5h`), `half an hour`. A bare number is minutes.',
  },
  { kind: 'number', label: typeLabel('number'), works: '`3` · `2.5` · `-1`', doesnt: 'Words (`three`).' },
  {
    kind: 'select',
    label: `${typeLabel('select')}, ${typeLabel('multi_select', 'hint')}`,
    works: 'An option’s label, any case: `P1` · `p2`',
    doesnt: 'Options that don’t exist yet: add them in Settings → Properties.',
  },
  {
    kind: 'text',
    label: typeLabel('text'),
    works: 'One word: `Ravi`, or several in quotes: `"Ravi and Sue"`',
    doesnt: 'Several words without quotes.',
  },
  {
    kind: 'boolean',
    label: typeLabel('boolean'),
    works: '`yes` · `no` · `true` · `false`; `/urgent` alone is yes',
    doesnt: '—',
  },
  {
    kind: 'tag',
    label: 'Tag',
    works: 'One word: `home` · `deep-work` · `q4_review`',
    doesnt: 'Spaces, or any of `, ( ) & | ! # [ ] "`',
  },
];

/** Editing in the row: prose, with keys in braces in the registry's notation (`{keys:Enter}`, ADR 102). */
export const CREATING_HELP_EDITING: HelpSection = {
  heading: 'Editing in the row',
  rows: [
    {
      codes: [],
      meaning:
        'Click a selected task’s title again, or press {keys:Enter}: the title opens for editing, with the task’s own fields after it.',
    },
    {
      codes: [],
      meaning:
        'Type `#home` or `tomorrow`: read as in quick entry, and a typed value replaces the field’s. The title you had isn’t read.',
    },
    {
      codes: [],
      meaning:
        '{keys:ArrowRight} at the end of the title reaches the fields, and {keys:Backspace} removes one. Click a field to pick another value.',
    },
    {
      codes: [],
      meaning:
        'A task that repeats shows it last (`every Mon`): remove it to stop the repeat, or type another to change it.',
    }, // [CMD-60]
    { codes: [], meaning: '{keys:Enter} saves everything as one step you can undo; {keys:Escape} cancels.' },
  ],
};

/** The backticked examples in a help text. */
export const helpCodes = (text: string): string[] => text.split('`').filter((_, i) => i % 2 === 1);
