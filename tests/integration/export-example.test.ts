import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Row, TableName } from '../../packages/storage/src/adapter';
import { SCHEMA } from '../../packages/storage/src/schema';
import { importData } from '../../packages/core/src/operations/import';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import { testCore } from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { REPO_ROOT } from '../../scripts/lib/paths';

// ADR 265 decision 1: the export format's reference shows an example file with a row for every trap a reader meets. It
// is an export the app made (its ids, order keys and instants are the app's), so it must stay one this version imports,
// and hold every column a row has, so a column added to the schema can't be missing from it.

const TEXT = readFileSync(join(REPO_ROOT, 'docs/spec/export-example.json'), 'utf8');
const FILE = JSON.parse(TEXT) as { tables: Record<TableName, Row[]> };
const rows = (table: TableName): Row[] => FILE.tables[table] ?? [];

describe('[EXP-01] the export format’s example file', () => {
  it('imports into an empty account with no problem', async () => {
    const t = await testCore();
    let imported = 0;
    await inTx(t.ctx, async (tx) => {
      imported = (await importData(tx, t.ctx, { text: TEXT, mode: 'empty' })).counts.tasks;
    });
    expect(imported).toBe(rows('task').filter((r) => r.isDeleted !== 1).length);
  });

  it.each(SYNCED_TABLES)('%s: every row holds exactly the columns a row of it has', (table) => {
    const columns = ['id', 'createdAt', 'updatedAt', 'isDeleted', ...Object.keys(SCHEMA[table])].sort();
    expect(rows(table).length).toBeGreaterThan(0);
    for (const row of rows(table)) expect(Object.keys(row).sort()).toEqual(columns);
  });

  it('shows every trap the reading rules name', () => {
    const tasks = rows('task');
    const series = tasks.find((r) => r.recurrence !== null);
    expect({
      trash: tasks.some((r) => r.isDeleted === 1),
      inheritsFromParent: tasks.some((r) => r.parent_id !== null && r.someday === null),
      fixedTime: tasks.some((r) => r.due_zone !== null && r.due_at !== null),
      doneCopy: tasks.some((r) => series && r.repeat_of === series.id),
      tagTakenOff: rows('task_tag').some((r) => r.isDeleted === 1),
      multiSelect: rows('task_option').length > 0,
      removedProperty: rows('property_def').some((r) => r.isDeleted === 1),
      inheritedSetting: rows('setting').some((r) => String(r.key).startsWith('inherited:')),
    }).toEqual({
      trash: true,
      inheritsFromParent: true,
      fixedTime: true,
      doneCopy: true,
      tagTakenOff: true,
      multiSelect: true,
      removedProperty: true,
      inheritedSetting: true,
    });
  });
});
