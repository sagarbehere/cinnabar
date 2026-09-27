// Shared test context for the filter package's tests (not exported from index.ts).
import type { CompileContext } from './compile';
import type { FilterProperty, SchemaContext } from './fields';
import type { InvertContext } from './invert';

export const PROPERTIES: FilterProperty[] = [
  {
    id: 'p-priority', key: 'priority', type: 'select',
    options: [{ id: 'o-p1', label: 'P1' }, { id: 'o-p2', label: 'P2' }, { id: 'o-p3', label: 'P3' }, { id: 'o-p4', label: 'P4' }],
  },
  {
    id: 'p-energy', key: 'energy', type: 'select',
    options: [{ id: 'o-high', label: 'high' }, { id: 'o-med', label: 'medium' }, { id: 'o-low', label: 'low' }],
  },
  { id: 'p-estimate', key: 'estimate', type: 'duration' },
  { id: 'p-waiting', key: 'waiting_on', type: 'text' },
  { id: 'p-points', key: 'points', type: 'number' },
  { id: 'p-billable', key: 'billable', type: 'boolean' },
  { id: 'p-link', key: 'link', type: 'url' },
  { id: 'p-started', key: 'started', type: 'date' },
  {
    // Awkward labels exercise quoting: a keyword, a duration look-alike, spaces, an id: prefix, and a case-duplicate pair.
    id: 'p-stage', key: 'stage', type: 'select',
    options: [
      { id: 'o-s-done', label: 'done' }, { id: 'o-s-60m', label: '60m' }, { id: 'o-s-prog', label: 'In progress' },
      { id: 'o-s-id', label: 'id:x' }, { id: 'o-s-a', label: 'Alpha' }, { id: 'o-s-b', label: 'alpha' },
    ],
  },
  {
    id: 'p-context', key: 'context', type: 'multi_select',
    options: [{ id: 'o-laptop', label: 'Laptop' }, { id: 'o-phone', label: 'Phone' }, { id: 'o-errand', label: 'Errand run' }],
  },
];

export const TASK_TITLES: Record<string, string> = {
  t1: 'Todo app',
  t2: 'Home',
  t3: 'Dup',
  t4: 'Dup',
  t5: 'Evolu spike',
};

export const schema: SchemaContext = {
  properties: PROPERTIES,
  tasks: {
    idsByTitle: (title) => Object.keys(TASK_TITLES).filter((id) => TASK_TITLES[id] === title),
    titleOf: (id) => TASK_TITLES[id],
  },
};

/** Sunday 27 September 2026, week starts Monday (the spec's reference date). */
export const ctx: CompileContext = { ...schema, today: '2026-09-27', weekStart: 1 };

/** t5 "Evolu spike" is a child of t1 "Todo app"; t6 is a child of t5. */
const ANCESTORS: Record<string, string[]> = { t1: [], t2: [], t5: ['t1'], t6: ['t5', 't1'] };
export const invertCtx: InvertContext = { ...ctx, ancestorIdsOf: (id) => ANCESTORS[id] };
