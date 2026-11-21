import { describe, expect, it } from 'vitest';
import { SCHEMA } from '../../packages/storage/src/schema';

// docs/architecture.md §4 rule 2 (R-50, B-03): a value two devices can edit independently is never read, changed and
// written back whole, since Evolu keeps the later write of a column. So every JSON column of the synced schema is
// either one value per row (a later write replaces one value, nothing else), or a whole value the owner approved
// (ADR 084 decision 2: one editor edits it as one thing, the later edit winning; a property's rename also rewrites a
// view's filter, sort, grouping, chips and drop rules whole, ADR 069), or edited by nothing yet. A new
// JSON column fails here until it is classified; the unit that first edits an unwritten one classifies it again.
const JSON_COLUMNS = {
  'task.recurrence': {
    kind: 'whole value',
    why: 'ADR 200 decision 19 (the owner’s Q3): a repeat, set whole by `setRepeat` ([DATA-53]) with its count in one group; never edited in parts',
  },
  'task_prop.value': {
    kind: 'one value per row',
    why: '[DATA-20] one row per task and property; a multi-select’s options are rows of task_option ([DATA-40])',
  },
  'task_prop.orphaned': {
    kind: 'one value per row',
    why: '[PROP-10] the one value a type change set aside, on its task and property’s row',
  },
  'property_def.options': { kind: 'whole value', why: 'ADR 084 decision 2: a property’s options, edited in its panel' },
  'property_def.default_value': {
    kind: 'unwritten',
    why: 'nothing reads or edits it yet: a property is created with none (ADR 124 decision 7)',
  },
  'view.filter': {
    kind: 'whole value',
    why: 'ADR 084 decision 2: a view’s filter, edited in the view editor; a property’s rename rewrites it too (ADR 069)',
  },
  'view.layout_opts': {
    kind: 'whole value',
    why: 'ADR 084 decision 2: a view’s display options, edited in the view editor ([VIEW-21] `count`), the later save winning',
  },
  'view.sort': { kind: 'whole value', why: 'ADR 084 decision 2: a view’s settings' },
  'view.group_by': { kind: 'whole value', why: 'ADR 084 decision 2: a view’s settings' },
  'view.chip_props': {
    kind: 'whole value',
    why: 'ADR 084 decision 2: a view’s settings ([PROP-14]: the choice of chips is its own column)',
  },
  'view.drop_rules': { kind: 'whole value', why: 'ADR 084 decision 2: a view’s drop rules' },
  'setting.value': {
    kind: 'one value per row',
    why: '[DATA-27] one row per setting, holding one value (`setSettingTx` takes no list or object)',
  },
} as const satisfies Record<string, { kind: 'one value per row' | 'whole value' | 'unwritten'; why: string }>;

describe('the JSON columns of the synced schema (§4 rule 2)', () => {
  it('[DATA-20] [DATA-27] [DATA-40] each is one value per row, a whole value the owner approved, or unwritten', () => {
    const inSchema = Object.entries(SCHEMA).flatMap(([table, columns]) =>
      Object.entries(columns)
        .filter(([, type]) => type === 'json')
        .map(([column]) => `${table}.${column}`),
    );
    expect(Object.keys(JSON_COLUMNS).sort()).toEqual(inSchema.sort());
  });
});
