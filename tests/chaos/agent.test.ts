import { afterEach, describe, expect, it } from 'vitest';
import {
  checkConverged,
  devicesOf,
  generator,
  LONG,
  NOTHING,
  openReplicas,
  rounds,
  seedTotals,
  SEEDS,
  tallied,
  type Device,
  type Random,
  type Replicas,
  type Tally,
} from './kit';
import { randomEdit } from './edits';
import type { AgentRunner, AgentToken, StepResult, UndoResult } from '../../packages/core/src/agent/runner';
import type { RefusalReason } from '../../packages/core/src/agent/checks';
import { REPAIR_DEVICE } from '../../packages/core/src/app-info';
import type { AgentStepInput } from '../../packages/core/src/agent/steps';
import type { StepToolName } from '../../packages/core/src/agent/presets';
import { queryFilter, queryRun } from '../../packages/core/src/agent/task-reads';
import { viewsAsListed } from '../../packages/core/src/agent/reads';
import { taskFieldsAsRead } from '../../packages/core/src/operations/if-unchanged';
import { readTaskAsRead } from '../../packages/core/src/task-as-read';
import { listTrash } from '../../packages/core/src/trash';
import { tagUsage } from '../../packages/core/src/tags';
import { loadSchema, propertyByKey } from '../../packages/core/src/query';
import { seedNewAccount } from '../../packages/core/src/views';
import { HOME_TIME_ZONE_SETTING, setSettingTx } from '../../packages/core/src/settings';
import { inTx } from '../../packages/core/src/tx';
import {
  addMockProperties,
  repeatStored,
  startedAgentRunner,
  storedRows,
  type TestCore,
} from '../../packages/core/src/testing';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// The chaos test with the agent (ADR 250 decision 27, Phase 8's exit; docs/reviews/2026-12-09-unit-8-plan.md):
// the Mac and the phone make the app's random edits while the agent, core's runner over a replica of its own, makes
// tool steps as a model sends them (ids and expected values from its own reads), each device offline and online at
// random; then all converge to one sound tree. Two tokens take turns, so `undo` races the other's steps. A refusal for
// the input, a stale field, a choice or a task gone is an answer; one for the zone, the preset, the ceiling, newer data
// or a request is a bug, and fails at once. Not raced here: the app's devices never edit views, tags or properties,
// so the agent's view, tag and property steps race task edits only (each pair is in `tests/sync/agent-writes.test.ts`);
// retries by request_id and the person's undo have their own tests.

const DEVICES = { 'mac-studio': 'Europe/Berlin', iphone: 'America/New_York', agent: 'Asia/Kolkata' };
const APP_DEVICES = ['mac-studio', 'iphone'];
/** The agent's kinds in the tally, apart from the app's edits of the same name (`undo`). */
const kindOf = (action: string) => `agent ${action}`;
const HOME_ZONE = 'Europe/Berlin';
const ROUNDS = LONG ? 120 : 30;
/** The agent's steps a round: enough that a rare tool runs more than three times in a short run. */
const AGENT_STEPS_A_ROUND = 3;
const CEILING = 1_000_000; // never binds: the ceiling has its own tests
const TOKENS: readonly AgentToken[] = [
  { id: 'tok-hermes', name: 'Hermes', preset: 'organiser', ceiling: CEILING },
  { id: 'tok-claude', name: 'Claude', preset: 'organiser', ceiling: CEILING },
];
/** Refusals that mean the test or the code is wrong, never the race. */
const NEVER: ReadonlySet<RefusalReason> = new Set<RefusalReason>([
  'home-zone',
  'preset',
  'ceiling',
  'newer',
  'request',
]);

/** What the agent reads before a step, through its runner's queue, as its read tools answer. */
const reads = (runner: AgentRunner) => ({
  /** Every task outside the Trash, open or done, as `query` with a WHERE that matches all lists them. */
  tasks: () =>
    runner.read(async (ctx) => {
      const schema = await loadSchema(ctx);
      const q = queryFilter(schema, { sql_where: '1 = 1' });
      if ('problem' in q) throw new Error(q.problem);
      return (await queryRun(ctx, schema, q.filter)).items.map((i) => i.id);
    }, 'chaos tasks'),
  task: (id: string) =>
    runner.read(async (ctx) => {
      const schema = await loadSchema(ctx);
      return readTaskAsRead(ctx, schema, id);
    }, 'chaos task'),
  trash: () => runner.read(async (ctx) => (await listTrash(ctx)).map((t) => t.id), 'chaos trash'),
  tags: () => runner.read(async (ctx) => (await tagUsage(ctx)).map((t) => t.tag), 'chaos tags'),
  views: () =>
    runner.read(async (ctx) => {
      const schema = await loadSchema(ctx);
      return viewsAsListed(ctx, schema);
    }, 'chaos views'),
});

type Reads = ReturnType<typeof reads>;
/** One of the agent's actions: a step's result, or `NOTHING` when there was nothing to act on. */
type Action = (o: {
  runner: AgentRunner;
  token: AgentToken;
  read: Reads;
  r: Random;
}) => Promise<StepResult | UndoResult | typeof NOTHING>;

const DATE_PHRASES = ['fri 5pm', 'tomorrow', 'next week', '5pm', 'today 9am', 'none'];
const FILTERS = ['#home', 'not done & #work', 'do <= today', 'estimate > 30m'];

/** The fields `update_task` sets, each with what `get_task` read for it, as a model echoes it ([AGENT-23]). */
async function expectedOf(read: Reads, id: string, fields: readonly string[]) {
  const t = await read.task(id);
  if (t.kind !== 'task') return null;
  const asRead = taskFieldsAsRead(t.task);
  const props = fields.filter((f) => f.startsWith('props.'));
  return {
    ...Object.fromEntries(fields.filter((f) => !f.startsWith('props.')).map((f) => [f, asRead[f] ?? null])),
    ...(props.length ? { props: Object.fromEntries(props.map((f) => [f.slice(6), asRead[f] ?? null])) } : {}),
  };
}

/** Runs a step tool with `input`, as the service runs a call. */
const call = <T extends StepToolName>(o: Parameters<Action>[0], tool: T, input: AgentStepInput<T>) =>
  o.runner.step(o.token, { tool }, input);

/** Every step tool the agent has, keyed by the tools' own type: a tool added to `AGENT_STEPS` fails to compile here. */
const ACTIONS: Record<StepToolName, Action> & { undo: Action } = {
  create_task: async (o) => {
    const parent = o.r.next() < 0.5 ? o.r.pick(await o.read.tasks()) : undefined;
    const place = parent ? { parent_id: parent } : {};
    if (o.r.next() < 0.3) return call(o, 'create_task', { line: `Call Bob ${o.r.below(100)} #home fri`, ...place });
    return call(o, 'create_task', {
      title: `Agent task ${o.r.below(1000)}`,
      ...(o.r.next() < 0.5 ? { do_date: o.r.pick(['fri 5pm', 'tomorrow', 'today 9am'])! } : {}),
      ...(o.r.next() < 0.4 ? { tags: [o.r.pick(['home', 'work', 'errand'])!] } : {}),
      ...(o.r.next() < 0.3 ? { props: { estimate: '45m' } } : {}),
      ...place,
    });
  },
  update_task: async (o) => {
    const id = o.r.pick(await o.read.tasks());
    if (!id) return NOTHING;
    const kind = o.r.below(8);
    if (kind === 0) return call(o, 'update_task', { ids: [id], notes_append: `Noted ${o.r.below(100)}` });
    if (kind === 1) return call(o, 'update_task', { ids: [id], tags: { add: [o.r.pick(['home', 'work'])!] } });
    if (kind === 2) {
      const expected = await expectedOf(o.read, id, ['repeat']);
      if (!expected) return NOTHING;
      const repeat = o.r.next() < 0.7 ? 'every week' : null;
      return call(o, 'update_task', { ids: [id], repeat, expected: { [id]: expected } });
    }
    const [field, value] = o.r.pick([
      ['title', `Renamed by agent ${o.r.below(1000)}`],
      ['do_date', o.r.pick(DATE_PHRASES)!],
      ['due_date', o.r.pick(['fri 5pm', '6pm', null])],
      ['deadline', o.r.pick(['oct 30', null, 'next fri'])],
      ['props.estimate', o.r.pick(['30m', '2h', null])],
    ] as const)!;
    const expected = await expectedOf(o.read, id, [field]);
    if (!expected) return NOTHING;
    const set = field === 'props.estimate' ? { props: { estimate: value } } : { [field]: value };
    return call(o, 'update_task', { ids: [id], ...set, expected: { [id]: expected } } as AgentStepInput<'update_task'>);
  },
  move_task: async (o) => {
    const ids = await o.read.tasks();
    const id = o.r.pick(ids);
    if (!id) return NOTHING;
    const parent = o.r.next() < 0.3 ? null : (o.r.pick(ids) ?? null);
    if (o.r.next() < 0.5) return call(o, 'move_task', { ids: [id], parent_id: parent });
    // beside a sibling, as a model places one it read: the sibling's own parent, after or before it
    const sibling = o.r.pick(ids.filter((x) => x !== id));
    const read = sibling ? await o.read.task(sibling) : null;
    if (!sibling || read?.kind !== 'task') return NOTHING;
    const side = o.r.next() < 0.5 ? { after: sibling } : { before: sibling };
    return call(o, 'move_task', { ids: [id], parent_id: read.task.parent?.id ?? null, ...side });
  },
  move_to_view: async (o) => {
    const id = o.r.pick(await o.read.tasks());
    const view = o.r.pick(await o.read.views());
    if (!id || !view) return NOTHING;
    return call(o, 'move_to_view', { ids: [id], view_id: view.id, subtasks: 'all' });
  },
  complete_task: async (o) => {
    const id = o.r.pick(await o.read.tasks());
    if (!id) return NOTHING;
    const t = await o.read.task(id);
    if (t.kind !== 'task') return NOTHING;
    const occurrence = t.task.repeat?.occurrence;
    return call(o, 'complete_task', {
      tasks: [{ id, ...(occurrence ? { occurrence } : {}) }],
      subtasks: o.r.pick(['all', 'only-this'] as const)!,
    });
  },
  reopen_task: async (o) => {
    const id = o.r.pick(await o.read.tasks());
    return id ? call(o, 'reopen_task', { ids: [id] }) : NOTHING;
  },
  skip_occurrence: async (o) => {
    for (const id of await o.read.tasks()) {
      const t = await o.read.task(id);
      const occurrence = t.kind === 'task' ? t.task.repeat?.occurrence : undefined;
      if (occurrence) return call(o, 'skip_occurrence', { tasks: [{ id, occurrence }] });
    }
    return NOTHING;
  },
  delete_task: async (o) => {
    const id = o.r.pick(await o.read.tasks());
    return id ? call(o, 'delete_task', { ids: [id] }) : NOTHING;
  },
  restore_task: async (o) => {
    const id = o.r.pick(await o.read.trash());
    return id ? call(o, 'restore_task', { id }) : NOTHING;
  },
  rename_tag: async (o) => {
    const tag = o.r.pick(await o.read.tags());
    return tag
      ? call(o, 'rename_tag', { from: tag, to: o.r.pick(['home', 'work', 'errand', 'later'])!, merge: true })
      : NOTHING;
  },
  delete_tag: async (o) => {
    const tag = o.r.pick(await o.read.tags());
    return tag ? call(o, 'delete_tag', { tag, confirm: true }) : NOTHING;
  },
  create_view: async (o) =>
    call(o, 'create_view', { name: `Agent view ${o.r.below(100)}`, filter: o.r.pick(FILTERS)! }),
  update_view: async (o) => {
    const view = o.r.pick((await o.read.views()).filter((v) => !v.builtin));
    if (!view) return NOTHING;
    return call(o, 'update_view', {
      id: view.id,
      filter: o.r.pick(FILTERS)!,
      expected: { filter: view.fields.filter },
    });
  },
  delete_view: async (o) => {
    const view = o.r.pick((await o.read.views()).filter((v) => !v.builtin));
    return view ? call(o, 'delete_view', { id: view.id }) : NOTHING;
  },
  update_property: async (o) => {
    const schema = await o.runner.read(loadSchema, 'chaos schema');
    const p = propertyByKey(schema, 'energy', { flagged: false });
    const option = o.r.pick(p.options);
    if (o.r.next() < 0.5 || !option) return call(o, 'update_property', { id: p.id, add: [`level ${o.r.below(100)}`] });
    return call(o, 'update_property', { id: p.id, relabel: [{ id: option.id, label: `${option.label}!` }] });
  },
  undo: async (o) => {
    const n = o.r.pick([1, 2])!;
    const preview = await o.runner.undo(o.token, {}, { n, dryRun: true });
    if (preview.kind === 'preview' && !preview.steps.length) return NOTHING; // this token has no step to take back
    return o.runner.undo(o.token, {}, { n });
  },
};
const WEIGHTS: [keyof typeof ACTIONS, number][] = [
  ['create_task', 6],
  ['update_task', 5],
  ['move_task', 4],
  ['move_to_view', 2],
  ['complete_task', 2],
  ['reopen_task', 1],
  ['skip_occurrence', 1],
  ['delete_task', 2],
  ['restore_task', 1],
  ['rename_tag', 1],
  ['delete_tag', 1],
  ['create_view', 1],
  ['update_view', 1],
  ['delete_view', 1],
  ['update_property', 1],
  ['undo', 2],
];
const WEIGHED = WEIGHTS.flatMap(([a, n]) => Array<keyof typeof ACTIONS>(n).fill(a));

/** One of the agent's actions, counted; a refusal the race can't explain fails the test. */
async function agentAction(runner: AgentRunner, r: Random, tally: Tally, made: Map<string, string>): Promise<void> {
  const name = r.pick(WEIGHED)!;
  const token = r.pick(TOKENS)!;
  await tallied(tally, kindOf(name), async () => {
    const result = await ACTIONS[name]({ runner, token, read: reads(runner), r });
    if (result !== NOTHING && result.kind === 'refused') {
      if (NEVER.has(result.reason)) throw new Error(`${name} refused for ${result.reason}: ${result.text}`);
    }
    if (result !== NOTHING && result.kind === 'done' && result.made.kind === 'created')
      made.set(result.made.id, `agent:${token.name}`); // the step's own task, never a sibling it re-keyed
    return result;
  });
}

/** The account as a person makes it on the Mac: the built-in views, the fixture's properties, a daily series, the home zone. */
async function accountOn(mac: TestCore): Promise<void> {
  await seedNewAccount(mac.ctx);
  await addMockProperties(mac);
  const series = await mac.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
  await repeatStored(mac, series, 'FREQ=DAILY');
  await inTx(mac.ctx, (tx) => setSettingTx(tx, mac.ctx, HOME_TIME_ZONE_SETTING, HOME_ZONE));
}

let sync: Replicas | undefined;
afterEach(() => sync?.close());
const totals = seedTotals();

describe('chaos: the Mac, the phone and the agent, random offline periods and concurrent edits', () => {
  for (const seed of SEEDS) {
    it(
      `[SYNC-06] [AGENT-27] seed ${seed}: the Mac, the phone and the agent converge to one sound tree`,
      { timeout: scaledTimeout(LONG ? 600_000 : 120_000) },
      async () => {
        const s = (sync = await openReplicas(DEVICES));
        const r = generator(seed);
        const devices = devicesOf(s, DEVICES);
        const [mac, , agentDevice] = devices as [Device, Device, Device];
        await accountOn(mac.core);
        await s.settled();
        const faults: string[] = [];
        const runner = await startedAgentRunner(agentDevice.core, {
          zone: null, // the account's, set on the Mac and synced: the agent never writes it
          // a failed job or an answer not kept; core's warnings are the repairs' notes, which the race makes
          report: (line, error) => void faults.push(`${JSON.stringify(line)} ${String(error)}`),
        });
        expect(runner.zone()).toBe(HOME_ZONE);
        agentDevice.agent = { runner, faults };
        const tally: Tally = {};
        const made = new Map<string, string>(); // each task a create_task step made, and its token's label
        await rounds(s, devices, r, ROUNDS, async (d) => {
          if (d !== agentDevice) return randomEdit(d, r, tally);
          for (let i = 0; i < AGENT_STEPS_A_ROUND; i++) await agentAction(runner, r, tally, made);
        });
        await checkConverged(s, devices);
        totals.add(tally);
        // the app's devices, the tokens and the repairs: a write on the agent's replica outside its runner would sign `agent`
        const labels = new Set([...APP_DEVICES, ...TOKENS.map((t) => `agent:${t.name}`), REPAIR_DEVICE]);
        const tasks = await storedRows(mac.core, 'task');
        expect(
          tasks.filter((t) => !labels.has(t.created_by as string) || !labels.has(t.updated_by as string)),
          'a task signed by a label no device or token has',
        ).toEqual([]);
        const byId = new Map(tasks.map((t) => [t.id as string, t.created_by]));
        const madeHere = [...made].filter(([id]) => byId.has(id));
        expect(madeHere.length, 'no task the agent made is still stored').toBeGreaterThan(0);
        expect(
          madeHere.filter(([id, label]) => byId.get(id) !== label),
          'created by another than its token',
        ).toEqual([]);
      },
    );
  }

  totals.itRanEveryKind(WEIGHTS.map(([a]) => kindOf(a)));
});
