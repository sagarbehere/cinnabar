// [UI-60] The "Filter syntax" sheet: example filters, each with what it means.
import { parseFilter, type SchemaContext } from '@cinnabar/filter';

export interface FilterExample {
  group: 'Status' | 'Dates' | 'Tags and properties' | 'Tree' | 'Titles' | 'Combining';
  /** What is typed. A pattern (`under:"…"`) is inserted as far as `insert` for you to finish. */
  text: string;
  meaning: string;
  /** Set for patterns: what goes into the field. */
  insert?: string;
  /** Plain words, which only the quick filter reads (as a title search, [UI-59]). */
  words?: true;
}

export const FILTER_EXAMPLES: readonly FilterExample[] = [
  { group: 'Status', text: 'open', meaning: 'Open tasks' },
  { group: 'Status', text: 'done', meaning: 'Done tasks' },
  { group: 'Status', text: 'inbox', meaning: 'In the Inbox' },
  { group: 'Status', text: '!someday', meaning: 'Not marked Someday' },
  { group: 'Dates', text: 'do <= today', meaning: 'To do today or earlier' },
  { group: 'Dates', text: 'do = tomorrow', meaning: 'To do tomorrow' },
  { group: 'Dates', text: 'do in this_week', meaning: 'To do this week' },
  { group: 'Dates', text: 'no do', meaning: 'No do date' },
  { group: 'Dates', text: 'due < today', meaning: 'Past its due date' },
  { group: 'Dates', text: 'deadline within next 7d', meaning: 'Deadline in the next 7 days' },
  { group: 'Dates', text: 'completed >= today', meaning: 'Completed today' },
  { group: 'Tags and properties', text: '#calls', meaning: 'Tagged #calls' },
  { group: 'Tags and properties', text: 'no tags', meaning: 'No tags' },
  { group: 'Tags and properties', text: 'priority = P1', meaning: 'Priority P1' },
  { group: 'Tags and properties', text: 'priority >= P2', meaning: 'Priority P2 or higher' },
  { group: 'Tags and properties', text: 'estimate < 60m', meaning: 'Estimated under an hour' },
  { group: 'Tags and properties', text: 'energy = high', meaning: 'Energy high' },
  { group: 'Tree', text: 'under:"…"', insert: 'under:"', meaning: 'Anywhere below a task: type its title' },
  { group: 'Tree', text: 'no parent', meaning: 'Top-level tasks only' },
  { group: 'Titles', text: 'invoice', words: true, meaning: 'Plain words: titles containing them (quick filter only)' },
  { group: 'Titles', text: 'title contains "call mum"', meaning: 'Titles containing “call mum”' },
  { group: 'Combining', text: 'open & #calls', meaning: 'Both: open and tagged #calls' },
  { group: 'Combining', text: '#calls | #admin', meaning: 'Either tag' },
  { group: 'Combining', text: '!#calls', meaning: 'Not tagged #calls' },
  { group: 'Combining', text: '(#calls | #admin) & priority = P1', meaning: 'Brackets group conditions' },
];

/** The examples that work with this schema (its properties), and every pattern. */
export function filterExamples(ctx: SchemaContext): FilterExample[] {
  return FILTER_EXAMPLES.filter((e) => e.insert !== undefined || e.words || parseFilter(e.text, ctx).ok);
}
