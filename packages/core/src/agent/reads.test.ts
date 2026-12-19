// ADR 250 decisions 3, 13 and 23: the values the agent's reads over settings and catalogues answer.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { LocalMutation, SyncStatus } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { instantMs } from '../clock';
import { agentSync, LOST_GRACE_MS } from '../sync-status';
import { FLAGGED_KEY_TEXT, propertyByKey } from '../query';
import { DEFAULT_WORKDAYS } from '../repeat-rule';
import { HOME_ZONE_NEEDED_TEXT, setSettingTx, WEEK_START_SETTING } from '../settings';
import {
  addMockProperties,
  createTestCore,
  fixedClock,
  receivedFromNewer,
  sidebarGroup,
  sidebarView,
  storedLocally,
  writtenElsewhere,
  type TestCore,
} from '../testing';
import { inTx } from '../tx';
import { storedBelow } from '../view-counts';
import { seedNewAccount } from '../views';
import { doneRow } from './ceiling';
import { AGENT_TOOLS } from './presets';
import { agentContext, homeZoneRefusal, propertiesAsListed, viewsAsListed, ZONE_FREE_TOOLS } from './reads';
import { contextText, countLine, moreText } from './words';

const token = { id: 'tok', name: 'claude', preset: 'look', ceiling: 100 };
const sync = { upToDate: true, words: `Synced. Up to date since ${FIXTURE_TODAY}T08:59:00.000Z.` };

describe('[AGENT-15] the tools that need a home time zone', () => {
  it('[AGENT-15] all but get_context, list_properties and list_tags refuse without one, in its words', () => {
    const refusing = AGENT_TOOLS.filter((t) => homeZoneRefusal(t, null) !== null).map((t) => t.name);
    expect(refusing).toEqual(AGENT_TOOLS.map((t) => t.name).filter((n) => !ZONE_FREE_TOOLS.has(n)));
    expect(homeZoneRefusal(AGENT_TOOLS[1]!, null)).toBe(HOME_ZONE_NEEDED_TEXT);
    expect(AGENT_TOOLS.filter((t) => homeZoneRefusal(t, 'Asia/Kolkata') !== null)).toEqual([]);
  });
});

describe('[AGENT-03] get_context', () => {
  const core = () => createTestCore({ clock: fixedClock() }); // 09:00 UTC on FIXTURE_TODAY

  it('[AGENT-03] [AGENT-15] today and the time in the home zone; none without one', async () => {
    const t = core();
    expect(await agentContext(t.ctx, { token, zone: 'Asia/Kolkata', sync, update: null })).toMatchObject({
      today: FIXTURE_TODAY,
      time: '14:30',
      zone: 'Asia/Kolkata',
      now: `${FIXTURE_TODAY}T09:00:00.000Z`,
    });
    expect(await agentContext(t.ctx, { token, zone: 'Pacific/Kiritimati', sync, update: null })).toMatchObject({
      today: FIXTURE_TODAY,
      time: '23:00',
    });
    expect(await agentContext(t.ctx, { token, zone: null, sync, update: null })).toMatchObject({
      today: null,
      time: null,
      zone: null,
    });
  });

  it('[AGENT-03] the week’s settings as the account holds them, else their defaults', async () => {
    const t = core();
    expect(await agentContext(t.ctx, { token, zone: null, sync, update: null })).toMatchObject({
      weekStart: 1,
      workdays: DEFAULT_WORKDAYS,
      timeFormat: '24h',
    });
    await inTx(t.ctx, (tx) => setSettingTx(tx, t.ctx, WEEK_START_SETTING, 7));
    expect((await agentContext(t.ctx, { token, zone: null, sync, update: null })).weekStart).toBe(7);
  });

  it('[AGENT-29] [AGENT-30] [AGENT-45] the token: its preset by name (none it can’t read), and its ceiling and byte limit left, never below 0', async () => {
    const t = core();
    const read = async (tk: typeof token) =>
      (await agentContext(t.ctx, { token: tk, zone: null, sync, update: null })).token;
    expect(await read(token)).toEqual({
      name: 'claude',
      preset: 'Look',
      ceiling: 100,
      ceilingLeft: 100,
      bytesLeft: 1_000_000,
    });
    await committed(
      t,
      doneRow(t.ctx, 'tok', { tasks: 40, bytes: 400_000 }),
      doneRow(t.ctx, 'other', { tasks: 99, bytes: 9 }),
    );
    expect(await read(token)).toMatchObject({ ceilingLeft: 60, bytesLeft: 600_000 });
    expect(await read({ ...token, ceiling: 30 })).toMatchObject({ ceilingLeft: 0, bytesLeft: 0 });
    expect((await read({ ...token, preset: 'curator' })).preset).toBeNull();
  });

  it('[AGENT-21] [AGENT-36] the sync as given, and whether the account holds newer data', async () => {
    const t = core();
    const lost = { upToDate: false, words: 'Syncing…' };
    expect(await agentContext(t.ctx, { token, zone: null, sync: lost, update: null })).toMatchObject({
      sync: lost,
      newerData: false,
    });
    receivedFromNewer(t, { table: 'task', id: await t.task({ title: 'Plan trip' }), column: 'flavour', value: 'mint' });
    expect((await agentContext(t.ctx, { token, zone: null, sync, update: null })).newerData).toBe(true);
  });

  it('[AGENT-03] its summary: today, the token, the sync, newer data; the home zone’s words without one', async () => {
    const t = core();
    const c = await agentContext(t.ctx, { token, zone: 'Asia/Kolkata', sync, update: null });
    expect(contextText(c)).toEqual([
      `Today is ${FIXTURE_TODAY}, 14:30 in Asia/Kolkata.`,
      'This token, “claude”, has the preset Look; it can change 100 more tasks and add 1,000,000 more bytes this hour (its ceiling is 100; its byte limit is 1,000,000).',
      sync.words,
    ]);
    const other = {
      ...c,
      today: null,
      token: { ...c.token, preset: null, ceilingLeft: 1, bytesLeft: 1 },
      sync: { upToDate: false, words: 'Syncing…' },
      newerData: true,
    };
    expect(contextText(other)).toEqual([
      HOME_ZONE_NEEDED_TEXT,
      'This token, “claude”, has a preset this version can’t read: it allows nothing; it can change 1 more task and add 1 more bytes this hour (its ceiling is 100; its byte limit is 1,000,000).',
      'Syncing…',
      'The account holds data from a newer version: writes are refused until the agent is updated.',
    ]);
  });

  it('[AGENT-46] carries a newer agent the check found, and says so last', async () => {
    const t = core();
    const update = { version: '0.2.0', page: 'https://example.org/releases/tag/agent-v0.2.0' };
    const c = await agentContext(t.ctx, { token, zone: 'Asia/Kolkata', sync, update });
    expect(c.update).toEqual(update);
    expect(contextText(c).at(-1)).toBe(
      'A newer agent is out: 0.2.0. Get it from https://example.org/releases/tag/agent-v0.2.0, and update with its install.sh install.',
    );
  });
});

/** Rows committed as the runner commits a step's count. */
async function committed(t: TestCore, ...rows: LocalMutation[]): Promise<void> {
  for (const r of rows) if (r.type === 'upsert') await storedLocally(t, '_agent_done', r.id, r.values);
}

describe('[AGENT-03] list_views', () => {
  it('[AGENT-03] [AGENT-13] every view in Settings → Views’ order, with its group, fields, count choice and counts', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const work = await sidebarGroup(t, 'Work');
    const saved = await sidebarView(t, 'Reading', null, false);
    const grouped = await sidebarView(t, 'Calls', work);
    await t.task({ title: 'Call the bank' });
    const listed = await viewsAsListed(t.ctx, await t.schema());
    const builtin = listed.filter((v) => v.builtin);
    expect(listed.slice(0, builtin.length)).toEqual(builtin); // the built-in views first
    expect(listed.slice(builtin.length).map((v) => [v.id, v.group])).toEqual([
      [grouped, { id: work, name: 'Work' }],
      [saved, null],
    ]);
    const inbox = listed.find((v) => v.fields.name === 'Inbox')!;
    expect(inbox).toMatchObject({ count: 'excluding', counts: { rest: 1, someday: 0 }, problems: [] });
    expect(inbox.fields.filter).toBe('open & inbox & no do & no tags & !someday');
    expect(listed.find((v) => v.id === saved)).toMatchObject({
      fields: { name: 'Reading', pinned: false, filter: '' },
      count: 'excluding',
    });
  });

  it('[AGENT-48] [VIEW-22] each view’s choice of what a parent’s chip shows: the open count unless it chose progress', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const projects = await sidebarView(t, 'Projects');
    await writtenElsewhere(t, 'view', projects, { layout_opts: JSON.stringify({ below: storedBelow('progress') }) });
    const listed = await viewsAsListed(t.ctx, await t.schema());
    expect(listed.find((v) => v.id === projects)).toMatchObject({
      below: 'progress',
      fields: { layout_opts: { below: 'progress' } },
    });
    expect(listed.filter((v) => v.builtin).map((v) => v.below)).toEqual(
      listed.filter((v) => v.builtin).map(() => 'open'),
    );
  });

  it('[AGENT-03] a view needing repair says why, and has no count when its list can’t be read', async () => {
    const t = createTestCore();
    const id = await sidebarView(t, 'Broken');
    await writtenElsewhere(t, 'view', id, {
      filter: JSON.stringify({ field: 'gone_prop', op: '=', value: 'x' }),
    });
    const [view] = await viewsAsListed(t.ctx, await t.schema());
    expect(view).toMatchObject({ id, counts: null });
    expect(view!.problems.length).toBeGreaterThan(0);
  });
});

describe('[AGENT-03] list_properties', () => {
  it('[AGENT-03] each property with its key, label, type, options by id and label, inheritance', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const listed = propertiesAsListed(s);
    expect(listed.map((p) => p.key)).toEqual(s.properties.map((p) => p.key));
    const priority = propertyByKey(s, 'priority', { flagged: false });
    expect(listed.find((p) => p.key === 'priority')).toEqual({
      id: priority.id,
      key: 'priority',
      label: priority.name,
      type: 'select',
      options: priority.options.map((o) => ({ id: o.id, label: o.label })),
      inherited: priority.inherited,
      problems: [],
    });
  });

  it('[AGENT-03] [PROP-22] options that can’t be read, and a key that needs a new name, in Settings’ words', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    await writtenElsewhere(t, 'property_def', propertyByKey(s, 'priority', { flagged: false }).id, { options: '[{' });
    await writtenElsewhere(t, 'property_def', propertyByKey(s, 'waiting_on', { flagged: false }).id, { key: 'due' });
    const listed = propertiesAsListed(await t.schema());
    expect(listed.find((p) => p.key === 'priority')).toMatchObject({
      options: [],
      problems: ['Its options aren’t readable.'],
    });
    const flagged = listed.at(-1)!;
    expect(flagged.key).toBe('due');
    expect(flagged.problems).toHaveLength(2);
    expect(flagged.problems[0]).toBe(FLAGGED_KEY_TEXT);
  });
});

describe('[AGENT-35] the answers’ words', () => {
  it('[AGENT-35] a list’s count line, and paging’s', () => {
    expect(countLine(0, 'tag', 'tags')).toBe('No tags.');
    expect(countLine(1, 'tag', 'tags')).toBe('1 tag.');
    expect(countLine(12, 'tag', 'tags')).toBe('12 tags.');
    expect(moreText(3, 'abc')).toBe('3 more: call again with cursor "abc", or narrow what you ask for.');
  });
});

describe('[AGENT-36] the agent’s sync, as get_context tells it', () => {
  const at = (time: string) => instantMs(`${FIXTURE_TODAY}T${time}:00.000Z`);
  const read = (status: SyncStatus, now = at('09:00')) => agentSync({ relay: 'wss://relay.example', status, now });

  it('[AGENT-36] up to date while synced, since when; syncing, and a connection lost within its grace, not yet', () => {
    expect(read({ state: 'synced', upToDateSince: at('08:59') })).toEqual({
      upToDate: true,
      words: `Synced. Up to date since ${FIXTURE_TODAY}T08:59:00.000Z.`,
    });
    expect(read({ state: 'syncing' })).toEqual({ upToDate: false, words: 'Syncing…' });
    expect(read({ state: 'none' })).toEqual({ upToDate: false, words: 'Syncing…' });
    expect(read({ state: 'lost', since: at('09:00') - LOST_GRACE_MS + 1 })).toEqual({
      upToDate: false,
      words: 'Syncing…',
    });
  });

  it('[AGENT-36] a connection lost past its grace, a problem, a change skipped: not up to date, in the app’s words', () => {
    const lost = read({ state: 'lost', since: at('08:00') });
    expect(lost.upToDate).toBe(false);
    expect(lost.words.startsWith(`Can’t reach the relay since ${FIXTURE_TODAY}T08:00:00.000Z`)).toBe(true);
    expect(read({ state: 'failed', problem: 'quota', detail: '' }).upToDate).toBe(false);
    expect(read({ state: 'skipped', detail: 'x' }).upToDate).toBe(false);
  });
});
