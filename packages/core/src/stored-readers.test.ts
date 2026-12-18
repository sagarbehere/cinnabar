import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DATE_GROUPS, isIsoDate, isRecord, literalProblem, type TaskRow } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage';
import { FIXED_FIELDS } from './date-group';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { builtinViewId, taskOptionId, taskPropId, taskTagId } from './ids';
import { createSidebarGroup, createView, moveSidebarGroup, pinTaskAsView } from './operations/views';
import { orderKeyProblem } from './ordering';
import { viewSections } from './sidebar-order';
import { createProperty } from './operations/properties';
import { loadProperties, loadSchema, paletteTasks, queryTasks, readOptions } from './query';
import { maintenance } from './maintenance';
import { listTrash } from './trash';
import { tagUsage } from './tags';
import { LOCAL_STATE } from './local-state';
import { readLocal, writeLocal } from './local-value';
import { readRecurrence, recurrenceText, repeatDoneOf } from './recurrence';
import { inTx } from './tx';
import {
  addMockProperties,
  createTestCore,
  runOp,
  storedAs,
  storedLocally,
  writtenElsewhere,
  type TestCore,
} from './testing';
import { ceilingUsed } from './agent/ceiling';
import { storedAnswer } from './agent/retry';
import { listSteps, pruneSteps } from './agent/undo-list';
import { loadSidebarGroups, loadViews, seedNewAccount, viewNeedsRepair } from './views';
import { readViewJson, type ViewJsonColumn } from './view-json';
import { isTestCode } from '../../../scripts/lib/paths'; // D11: the path classes' one owner

// B-04 (lesson 6, §4 rule 3): sync, an import or a newer version store what a write check refuses. Every stored
// value's reader takes it without throwing, and reads it as unset, as needing repair, or (named) as it is. Each
// entry says which write checks it stands for; every check is an entry's, or exempt with its reason.

/** What core reads at start and on each refresh: none of it may throw. */
async function readAll(t: TestCore) {
  const schema = await loadSchema(t.ctx);
  const views = await loadViews(t.ctx);
  return {
    tasks: await queryTasks(t.ctx, schema),
    properties: await loadProperties(t.ctx),
    views,
    needRepair: new Set(views.filter((v) => viewNeedsRepair(schema, v)).map((v) => v.id)),
    groups: await loadSidebarGroups(t.ctx),
    tags: await tagUsage(t.ctx),
  };
}
type Read = Awaited<ReturnType<typeof readAll>>;
type Stored = string | null;
interface Entry {
  checks: readonly string[];
  refused: fc.Arbitrary<Stored>;
  /** Writes the refused value as another device would, and returns how it must read. */
  store: (t: TestCore, v: Stored) => Promise<(r: Read) => void>;
}

const anyText = fc.oneof(
  fc.string(),
  fc.jsonValue().map((v) => JSON.stringify(v)),
  fc.constant(null),
);
const blank = fc.constantFrom(null, '', '  ', '\n');

const taskField = (
  column: string,
  refused: fc.Arbitrary<Stored>,
  reads: (task: TaskRow | undefined, v: Stored) => void,
): Entry => ({
  checks: ['taskFieldProblem'],
  refused,
  store: async (t, v) => {
    const id = await storedAs(t, { [column]: v });
    return (r) =>
      reads(
        r.tasks.find((x) => x.id === id),
        v,
      );
  },
});
const notSet = (column: 'do_date' | 'due_date' | 'deadline' | 'do_time') => (task: TaskRow | undefined) =>
  expect(task?.[column]).toBeNull(); // [DATA-43]
const notADate = fc.string().filter((s) => !isIsoDate(s));

/** A view's JSON column: one its readers can't take reads as the default, and the view needs repair ([PROP-12]). */
const viewColumn = (column: ViewJsonColumn): Entry => ({
  checks: ['viewProblems', 'sortProblems', 'groupingProblems', 'ruleProblem', 'ruleProblems'],
  refused: anyText.filter((v) => v !== null && v !== '' && 'problem' in readViewJson(column, v)),
  store: async (t, v) => {
    const id = await runOp(t, createView, { name: 'Deep work', filter: { all: [] }, pinned: true });
    await writtenElsewhere(t, 'view', id, { [column]: v });
    return (r) => {
      expect(r.views.find((x) => x.id === id)?.unreadable).toContain(column);
      expect(r.needRepair.has(id)).toBe(true);
    };
  },
});
const viewText = (
  column: 'name' | 'layout' | 'order_key',
  refused: fc.Arbitrary<Stored>,
  checks = ['viewShapeProblem'],
): Entry => ({
  checks,
  refused,
  store: async (t, v) => {
    const id = await runOp(t, createView, { name: 'Deep work', filter: { all: [] }, pinned: true });
    await writtenElsewhere(t, 'view', id, { [column]: v });
    return (r) => expect(r.views.find((x) => x.id === id)?.name).toEqual(expect.any(String));
  },
});
/** A property's column: the property still loads, and the schema with it. */
const propertyColumn = (
  column: string,
  refused: fc.Arbitrary<Stored>,
  checks: readonly string[],
  reads = (p: Read['properties'][number] | undefined, _v: Stored) => expect(typeof p?.key).toBe('string'),
): Entry => ({
  checks,
  refused,
  store: async (t, v) => {
    await addMockProperties(t);
    const { id } = (await t.schema()).properties.find((x) => x.key === 'context')!;
    await writtenElsewhere(t, 'property_def', id, { [column]: v });
    return (r) =>
      reads(
        r.properties.find((p) => p.id === id),
        v,
      );
  },
});

const STORED: Record<string, Entry> = {
  'task.title': taskField('title', blank, (task) => expect(task).toBeDefined()),
  'task.status': taskField(
    'status',
    fc.string().filter((s) => s !== 'open' && s !== 'done'),
    (task) => expect(task?.status).toBe('open'),
  ),
  'task.kind': {
    ...taskField(
      'kind',
      fc.string().filter((s) => s !== 'task' && s !== 'reminder'),
      (task) => expect(task?.kind).toBe('task'), // [DATA-69] another version's or a damaged kind reads as a task
    ),
    checks: ['taskFieldProblem', 'kindProblem'],
  },
  'task.do_date': taskField('do_date', notADate, notSet('do_date')),
  'task.due_date': taskField('due_date', notADate, notSet('due_date')),
  'task.deadline': taskField('deadline', notADate, notSet('deadline')),
  'task.do_time': taskField(
    'do_time',
    fc.string().filter((s) => literalProblem('time', s) !== null),
    notSet('do_time'),
  ),
  // [EXP-11] ADR 200, from the catalogue (R-379): each fixed group's time not HH:MM, or without its date, reads as no time; one
  // in a zone the app doesn't know shows its instant.
  ...Object.fromEntries(
    FIXED_FIELDS.flatMap((field) => {
      const g = DATE_GROUPS[field];
      const group = (v: Row) => ({
        [field]: '2026-11-09',
        [g.time]: '17:00',
        [g.zone]: 'UTC',
        [g.at]: '2026-11-09T17:00:00.000Z',
        ...v,
      });
      const time: Entry = {
        checks: ['dateGroupProblems', 'taskFieldProblem'],
        refused: fc.oneof(
          fc.string().filter((s) => literalProblem('time', s) !== null),
          fc.constant('17:00'),
        ),
        store: async (t, v) => {
          const id = await storedAs(t, group(v === '17:00' ? { [field]: null } : { [g.time]: v }));
          return (r) => expect(r.tasks.find((x) => x.id === id)).toMatchObject({ [g.time]: null, [g.at]: null });
        },
      };
      const zone: Entry = {
        checks: ['dateGroupProblems'],
        refused: fc.oneof(
          fc.string().filter((s) => s.trim() !== '' && !/^[A-Z]/.test(s)),
          fc.constant('Mars/Olympus'),
        ),
        store: async (t, v) => {
          const id = await storedAs(t, group({ [g.zone]: v }));
          return (r) =>
            expect(r.tasks.find((x) => x.id === id)).toMatchObject({ [g.at]: '2026-11-09T17:00:00.000Z', [g.zone]: v });
        },
      };
      return [
        [`task.${g.time}`, time],
        [`task.${g.zone}`, zone],
      ];
    }),
  ),
  // The do time without its date reads as none (a do time's form: `task.do_time` above).
  'task.do_time without its date': {
    checks: ['dateGroupProblems'],
    refused: fc.constant('09:30'),
    store: async (t, v) => {
      const id = await storedAs(t, { do_date: null, do_time: v });
      return (r) => expect(r.tasks.find((x) => x.id === id)).toMatchObject({ do_time: null });
    },
  },
  // [DATA-51] R-410: a repeat that can't be read reads as such, and nothing acts on it; a count that isn't one reads as 0,
  // in tasks_v as in `repeatDoneOf`, the writer's reader.
  'task.recurrence': {
    checks: ['repeatProblems'],
    refused: fc.oneof(
      fc.constantFrom(
        'not json',
        '[1]',
        '7',
        JSON.stringify({ v: 2, rule: 'FREQ=DAILY', from: 'schedule', anchor: 'do' }),
        JSON.stringify({ v: 1, rule: 'RRULE:FREQ=DAILY;INTERVAL=1', from: 'schedule', anchor: 'do' }),
      ),
      fc.dictionary(fc.string(), fc.jsonValue()).map((v) => JSON.stringify({ ...v, v: 1 })),
    ),
    store: async (t, recurrence) => {
      const id = await storedAs(t, { recurrence, repeat_done: 0 });
      return (r) => {
        const task = r.tasks.find((x) => x.id === id);
        expect(task).toMatchObject({ repeat_done: 0 });
        expect(readRecurrence(task?.recurrence)).toBe('unreadable'); // nothing acts on it: completing it completes it plainly
      };
    },
  },
  'task.repeat_done': {
    checks: ['repeatProblems'],
    refused: fc.constantFrom('-1', '2.5', 'x', String(2 ** 53)),
    store: async (t, v) => {
      const stored = v === 'x' ? v : Number(v); // numbers as numbers (the stand-in's INTEGER affinity would turn a number's text into one)
      const id = await storedAs(t, { recurrence: recurrenceText('FREQ=DAILY', 'schedule', 'do'), repeat_done: stored });
      return (r) => {
        expect(r.tasks.find((x) => x.id === id)?.repeat_done).toBe(0);
        expect(repeatDoneOf(stored)).toBe(0);
      };
    },
  },
  'task.order_key': {
    ...taskField('order_key', fc.oneof(fc.string(), fc.constant(null)), (task) => expect(task).toBeDefined()),
    checks: ['orderKeyProblem'],
  },
  'task_tag.tag': {
    checks: ['storedTagProblem', 'tagProblem'],
    refused: fc.string().filter((s) => s === '' || s !== s.trim().toLowerCase() || /[\s,#]/.test(s)),
    store: async (t, tag) => {
      const id = await t.task({ title: 'Plan trip' });
      await writtenElsewhere(t, 'task_tag', taskTagId(t.ctx, id, String(tag)), { task_id: id, tag, isDeleted: 0 });
      return (r) => expect(r.tasks.map((x) => x.id)).toContain(id);
    },
  },
  'task_prop.value': {
    checks: ['valueProblem', 'literalProblem'],
    refused: anyText,
    store: async (t, value) => {
      await addMockProperties(t);
      const p = (await t.schema()).properties.find((x) => x.key === 'priority')!;
      const id = await t.task({ title: 'Plan trip' });
      await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, p.id), {
        task_id: id,
        property_id: p.id,
        value,
        isDeleted: 0,
      });
      return (r) => expect(r.tasks.map((x) => x.id)).toContain(id);
    },
  },
  // [PROP-27] A date property's value with a time a write refuses: its time doesn't read, its date (when one) does.
  'task_prop.value of a date with a time': {
    checks: ['timedValueProblem'],
    refused: fc
      .oneof(
        fc.record({
          date: fc.constant('2026-11-09'),
          time: fc.string().filter((s) => literalProblem('time', s) !== null),
          zone: fc.constant('UTC'),
          at: fc.constant('2026-11-09T17:00:00.000Z'),
        }),
        fc.record({
          date: fc.constant('2026-11-09'),
          time: fc.constant('17:00'),
          zone: fc.oneof(fc.constant(''), fc.integer(), fc.constant(null)),
          at: fc.constant('2026-11-09T17:00:00.000Z'),
        }),
        fc.record({
          date: fc.oneof(fc.string(), fc.integer()),
          time: fc.constant('17:00'),
          zone: fc.constant('UTC'),
          at: fc.oneof(fc.integer(), fc.string()),
        }),
        fc.dictionary(fc.string(), fc.jsonValue()),
      )
      .map((v): Stored => JSON.stringify(v)),
    store: async (t, value) => {
      const p = await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
      const id = await t.task({ title: 'Plan trip' });
      await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, p), {
        task_id: id,
        property_id: p,
        value,
        isDeleted: 0,
      });
      return (r) => expect(r.tasks.find((x) => x.id === id)).toMatchObject({ review__time: null, review__at: null });
    },
  },
  // [PROP-27] [EXP-11] One in a zone this app doesn't know: an import refuses it; read, it shows its instant, as a task's own time does.
  'task_prop.value of a date in an unknown zone': {
    checks: ['unknownZoneProblem'],
    refused: fc.constantFrom('Mars/Olympus', 'utc', '+02:00'),
    store: async (t, zone) => {
      const p = await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
      const id = await t.task({ title: 'Plan trip' });
      const value = { date: '2026-11-09', time: '17:00', zone: String(zone), at: '2026-11-09T17:00:00.000Z' };
      await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, p), {
        task_id: id,
        property_id: p,
        value: JSON.stringify(value),
        isDeleted: 0,
      });
      return (r) =>
        expect(r.tasks.find((x) => x.id === id)).toMatchObject({
          review: '2026-11-09',
          review__at: '2026-11-09T17:00:00.000Z',
          review__zone: zone,
        });
    },
  },
  'task_option.option_id': {
    checks: [],
    refused: fc.constantFrom(null, ''),
    store: async (t, option) => {
      await addMockProperties(t);
      const p = (await t.schema()).properties.find((x) => x.type === 'multi_select')!;
      const id = await t.task({ title: 'Plan trip' });
      await writtenElsewhere(t, 'task_option', taskOptionId(t.ctx, id, p.id, String(option)), {
        task_id: id,
        property_id: p.id,
        option_id: option,
        isDeleted: 0,
      });
      return (r) => expect(r.tasks.map((x) => x.id)).toContain(id);
    },
  },
  'property_def.key': propertyColumn('key', fc.oneof(fc.string(), fc.constant(null)), [
    'propertyDefProblem',
    'keyProblem',
  ]),
  'property_def.name': propertyColumn('name', blank, ['propertyDefProblem']),
  'property_def.type': propertyColumn('type', fc.oneof(fc.string(), fc.constant(null)), [
    'propertyDefProblem',
    'propertyTypeProblem',
  ]),
  'property_def.options': propertyColumn(
    'options',
    anyText.filter((v) => v !== null && v !== '' && 'problem' in readOptions(v)),
    ['propertyDefProblem'],
    (p) => {
      expect(p?.options).toEqual([]);
      expect(p?.unreadable).toBe('Its options aren’t readable.'); // [DATA-12]
    },
  ),
  'view.name': viewText('name', blank),
  'view.layout': viewText('layout', fc.string()), // read as stored: only the list layout exists, and nothing reads a view's layout yet
  'view.order_key': viewText('order_key', fc.oneof(fc.string(), fc.constant(null)), ['orderKeyProblem']),
  'property_def.order_key': propertyColumn('order_key', fc.oneof(fc.string(), fc.constant(null)), ['orderKeyProblem']),
  'view.filter': viewColumn('filter'),
  'view.layout_opts': viewColumn('layout_opts'),
  'view.chip_props': viewColumn('chip_props'),
  'view.drop_rules': viewColumn('drop_rules'),
  // [DATA-66] ADR 218 decision 14: a group id no live group has reads as in Saved views; on a built-in view, any group reads as built-in
  'view.sidebar_group_id': {
    checks: ['viewGroupProblem'],
    refused: fc.oneof(fc.string(), fc.constant(null)), // on your view as it is; on a built-in view, null stands for a live group's id
    store: async (t, v) => {
      const yours = await runOp(t, createView, { name: 'Deep work', filter: { all: [] }, pinned: true });
      let live = '';
      await inTx(t.ctx, async (tx) => void (live = await createSidebarGroup(tx, t.ctx, { name: 'Work' })));
      await seedNewAccount(t.ctx);
      const builtin = builtinViewId(t.ctx, 'today');
      await writtenElsewhere(t, [
        { table: 'view', id: yours, values: { sidebar_group_id: v } },
        { table: 'view', id: builtin, values: { sidebar_group_id: v ?? live } },
      ]);
      return (r) => {
        const laid = viewSections(r.views, r.groups);
        expect(laid.builtin.map((x) => x.id)).toContain(builtin);
        expect(laid.sections.find((x) => x.group === null)?.views.map((x) => x.id)).toContain(yours);
      };
    },
  },
  'sidebar_group.order_key': {
    checks: ['orderKeyProblem'],
    refused: fc.oneof(fc.string(), fc.constant(null)),
    store: async (t, key) => {
      const ids: string[] = [];
      for (const name of ['Home', 'Work'])
        await inTx(t.ctx, async (tx) => void ids.push(await createSidebarGroup(tx, t.ctx, { name })));
      await writtenElsewhere(t, 'sidebar_group', ids[0]!, { order_key: key });
      // a key beside it is made as if it were missing (Q44): a move of the other group past it still writes a readable key
      await inTx(t.ctx, (tx) => moveSidebarGroup(tx, t.ctx, { id: ids[1]!, position: 'first' }));
      return (r) => {
        expect(r.groups.map((g) => g.id).sort()).toEqual([...ids].sort());
        expect(orderKeyProblem(r.groups.find((g) => g.id === ids[1])!.order_key)).toBeNull();
      };
    },
  },
  'sidebar_group.name': {
    checks: ['groupNameProblem'],
    refused: blank,
    store: async (t, name) => {
      let id = '';
      await inTx(t.ctx, async (tx) => void (id = await createSidebarGroup(tx, t.ctx, { name: 'Work' })));
      await writtenElsewhere(t, 'sidebar_group', id, { name });
      return (r) => expect(r.groups.map((g) => g.id)).toContain(id);
    },
  },
};

/** Checks no entry stands for, each with its reason. A check leaves when an entry names it. */
const EXEMPT: Readonly<Record<string, string>> = {
  settingProblem: 'its reader is the check itself (`SETTINGS`), with its own property test in settings.test.ts',
  relayProblem:
    'the relay is kept on one device (LocalState): its readers are in `LOCAL_STATE`, asked below, and `readSync` has its own property test in relay.test.ts',
  labelProblem:
    'the device label is kept on one device (LocalState): its reader is in `LOCAL_STATE`, asked below; a synced `updated_by` is only shown, as text',
  agentNameProblem:
    'an agent token’s name is kept in the agent’s own settings file, never synced; its synced form, `agent:<name>` in `updated_by`, is only shown, as text',
  depthProblem:
    'a chain deeper than MAX_DEPTH that sync stores is read as [TREE-08] says: tree.test.ts holds the schema’s ancestors equal to tasks_v’s past it',
  blockDepthProblem: 'depthProblem for a block moved together (B-103), the same check: depthProblem’s reason',
  importProblem: 'a check of a file being imported, not of a stored value',
  undoCountProblem: 'a check of how many steps an undo call takes back, an argument never stored',
  importProblems: 'a check of a file being imported: it asks the checks above of each row',
  dropRuleProblems: 'the view editor’s check of rules against sample tasks; nothing it checks is stored',
  blockingRuleProblem:
    'D99: rules checked against the sample tasks as they are now, which change; a stored view whose rules block is read as any view, the editor showing the warning',
  sqlGrammarProblem:
    'part of raw SQL’s check (`checkReadOnlySql`), which `viewProblems` asks of a stored filter (view.filter)',
};

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
/** Every exported write check (`…Problem`, `…Problems`) of core and filter, from the modules themselves. */
async function writeChecks(): Promise<string[]> {
  const files = globSync('packages/{core,filter}/src/**/*.ts', { cwd: REPO }).filter((f) => !isTestCode(f));
  const names = new Set<string>();
  for (const f of files) {
    const mod = (await import(`${REPO}${f}`)) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod))
      if (typeof value === 'function' && /Problems?$/.test(name)) names.add(name);
  }
  return [...names].sort();
}

describe('stored values a write check refuses (B-04, lesson 6)', () => {
  for (const [value, entry] of Object.entries(STORED)) {
    it(`[DATA-12] [DATA-15] [DATA-43] [PROP-12] ${value}: its readers take it without throwing, and read it as the entry says`, async () => {
      await fc.assert(
        fc.asyncProperty(entry.refused, async (v) => {
          const t = createTestCore();
          const reads = await entry.store(t, v);
          reads(await readAll(t));
        }),
        { numRuns: 60 },
      );
    });
  }

  it('every write check of core and filter is an entry’s, or exempt with its reason', async () => {
    const checks = await writeChecks();
    expect(checks.length).toBeGreaterThan(15);
    const named = new Set(Object.values(STORED).flatMap((e) => e.checks));
    expect(
      checks.filter((c) => !named.has(c) && !(c in EXEMPT)),
      'a write check with no reader test: add an entry, or exempt it with a reason',
    ).toEqual([]);
    expect(
      Object.keys(EXEMPT).filter((c) => named.has(c) || !checks.includes(c)),
      'exempt, but named by an entry (or gone)',
    ).toEqual([]);
  });
});

describe('values kept on this device only (R-142, ADR 160, lesson 6)', () => {
  it('[DATA-13] every local value core defines is in the catalogue, so it has a reader test and a join carries it if it is the device’s', async () => {
    const files = globSync('packages/core/src/**/*.ts', { cwd: REPO }).filter((f) => !isTestCode(f));
    const listed = new Set<unknown>(LOCAL_STATE);
    const missing: string[] = [];
    let found = 0;
    for (const f of files) {
      const mod = (await import(`${REPO}${f}`)) as Record<string, unknown>;
      for (const [name, v] of Object.entries(mod)) {
        if (!isRecord(v) || typeof v.key !== 'string' || typeof v.scope !== 'string' || typeof v.read !== 'function')
          continue;
        found++;
        if (!listed.has(v)) missing.push(`${f}: ${name}`);
      }
    }
    expect(found).toBeGreaterThanOrEqual(LOCAL_STATE.length);
    expect(missing, 'a LocalValue missing from LOCAL_STATE').toEqual([]);
  });

  it('[DATA-13] each has a key of its own', () => {
    const keys = LOCAL_STATE.map((v) => v.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  for (const value of LOCAL_STATE) {
    it(`[DATA-13] ${value.key}: whatever is kept, its reader never throws, and what it reads is kept and read back the same`, async () => {
      await fc.assert(
        fc.asyncProperty(fc.oneof(fc.jsonValue(), fc.anything()), async (kept) => {
          const local = createMemoryLocalState({ [value.key]: kept });
          const read = await readLocal(local, value);
          if (read === undefined) return;
          await writeLocal(local, value, read);
          expect(await readLocal(local, value)).toEqual(read);
        }),
        { numRuns: 200 },
      );
    });
  }
});

describe("a task's stored title, one reading (R-219, lesson 6)", () => {
  // null is what any adapter can hold; a number stays a number in Evolu's columns (the test adapter's text column turns it into text)
  it("[UI-63] [CMD-31] [VIEW-05] [TREE-09] [TREE-18] a title that isn't text reads '' in every reader, never \"null\"", async () => {
    const t = createTestCore();
    const [live, trashed, parent, child, a, b] = [
      await t.task({ title: 'Plan trip' }),
      await t.task({ title: 'Call mum' }),
      await t.task({ title: 'Gone' }),
      await t.task({ title: 'Left' }),
      await t.task({ title: 'A' }),
      await t.task({ title: 'B' }),
    ];
    const now = t.ctx.clock.now();
    await writtenElsewhere(t, [
      { table: 'task', id: live, values: { title: null } },
      { table: 'task', id: trashed, values: { title: null, isDeleted: 1, deleted_at: null } }, // in the Trash without a time, until the repair
      { table: 'task', id: parent, values: { title: null, isDeleted: 1, deleted_at: now } },
      { table: 'task', id: child, values: { title: null, parent_id: parent } }, // a live task under a deleted parent ([TREE-18])
      { table: 'task', id: a, values: { title: null, parent_id: b } },
      { table: 'task', id: b, values: { title: null, parent_id: a } }, // a loop ([TREE-09])
    ]);
    const s = await t.schema();
    expect((await queryTasks(t.ctx, s, { filter: { all: [] } })).find((r) => r.id === live)?.title).toBe('');
    expect(s.taskState?.(live).title).toBe('');
    expect((await paletteTasks(t.ctx)).find((r) => r.id === live)?.title).toBe('');
    expect((await listTrash(t.ctx)).find((r) => r.id === trashed)).toMatchObject({ title: '', deletedAt: null });
    await expect(
      inTx(t.ctx, async (tx) => void (await pinTaskAsView(tx, t.ctx, s, { taskId: live, groupId: null }))),
    ).rejects.toThrow('A view needs a name.');
    const repaired = await maintenance(t.ctx);
    expect(repaired.cycles.map((r) => r.title)).toEqual(['']);
    expect(repaired.orphans.map((r) => [r.title, r.parentTitle])).toEqual([['', '']]);
  });
});

describe('the agent’s rows kept on its device (ADR 250 decisions 8–10, lesson 6)', () => {
  // Another version, damage or a hand edit may leave anything a column can hold; every reader takes it without throwing.
  const stored = fc.oneof(
    fc.constant(null),
    fc.string(),
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    fc.integer(),
    fc.json(),
    fc.constant('2026-09-27T12:00:00.000Z'),
  );
  it('[AGENT-25] [AGENT-26] [AGENT-30] [AGENT-45] any stored step, count or answer reads as a step, newer, unreadable or none, never a throw', async () => {
    await fc.assert(
      fc.asyncProperty(
        stored,
        stored,
        stored,
        stored,
        stored,
        stored,
        stored,
        async (body, seq, at, tasks, bytes, request, answer) => {
          const t = createTestCore();
          await storedLocally(t, '_agent_step', 's', { token: 'tok', body, seq, at });
          await storedLocally(t, '_agent_done', 'd', { token: 'tok', at, tasks, bytes, request_id: request, answer });
          for (const step of await listSteps(t.ctx, 'tok'))
            expect(['step', 'newer', 'unreadable']).toContain(step.kind);
          await pruneSteps(t.ctx, 'tok', 'x');
          const used = await ceilingUsed(t.ctx, 'tok');
          expect([used.tasks >= 0, used.bytes >= 0, Number.isInteger(used.bytes)]).toEqual([true, true, true]);
          if (typeof request === 'string') {
            const found = await storedAnswer(t.ctx, 'tok', request);
            expect(found === null || ['answer', 'unreadable'].includes(found.kind)).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('a property value of a shape no reader here takes (ADR 251, lesson 6)', () => {
  it('[DATA-41] [DATA-15] on a text, number, select or yes/no property it reads as no value of its own, whatever its JSON', async () => {
    const t = createTestCore();
    const types = ['text', 'number', 'select', 'boolean'] as const;
    const props = [];
    for (const type of types) props.push(await runOp(t, createProperty, { key: `p_${type}`, name: `P ${type}`, type }));
    const shapes = [{ rich: 'Phone' }, ['a', 1], [{ date: '2026-12-07' }], null];
    for (const shape of shapes) {
      const id = await t.task({ title: 'Plan trip' });
      for (const p of props)
        await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, p), {
          task_id: id,
          property_id: p,
          value: JSON.stringify(shape),
          isDeleted: 0,
        });
      const [row] = await queryTasks(t.ctx, await t.schema(), { ids: [id] });
      for (const type of types) {
        expect(row?.[`p_${type}__own`] ?? null, `${type} ${JSON.stringify(shape)}`).toBeNull();
        expect(row?.[`p_${type}`] ?? null).toBe(type === 'boolean' ? false : null); // a yes/no is never empty ([DATA-31])
      }
    }
  });
});
