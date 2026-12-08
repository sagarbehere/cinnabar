// [AGENT-03] The read tools over settings and catalogues, each against core's test storage: its text and its structured
// result, which its output schema takes; [AGENT-15]'s refusal without a home time zone.
import { HOME_ZONE_NEEDED_TEXT, PERSON_DATA_TEXT, STALE_CURSOR_TEXT } from '@cinnabar/core/agent';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { trashed } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { dataOf, servedAccount, sync, textOf, tokenEntry } from '../testing';

/** The read tools' account: as claude (Look), with the mock properties, in Europe/Berlin unless given. */
const account = (zone?: string | null) =>
  servedAccount({ token: tokenEntry('claude'), properties: true, ...(zone === undefined ? {} : { zone }) });

describe('[AGENT-03] the reads over settings and catalogues', () => {
  it('[AGENT-03] get_context: today in the home zone, the token, the sync; its lines, then its data marked', async () => {
    const { call } = await account();
    const a = await call('get_context');
    expect(dataOf(a)).toMatchObject({
      today: FIXTURE_TODAY,
      time: '11:00',
      zone: 'Europe/Berlin',
      token: { name: 'claude', preset: 'Look', ceiling: 100, ceilingLeft: 100 },
      sync,
      newerData: false,
    });
    expect(textOf(a).split('\n').slice(0, 4)).toEqual([
      `Today is ${FIXTURE_TODAY}, 11:00 in Europe/Berlin.`,
      'This token, “claude”, has the preset Look; it can change 100 more tasks this hour (its ceiling is 100).',
      sync.words,
      PERSON_DATA_TEXT,
    ]);
    expect(a.ids ?? []).toEqual([]); // [AGENT-07] it names no row
  });

  it('[AGENT-03] list_views: every view with its id, settings, count choice and counts', async () => {
    const { t, call } = await account();
    await t.task({ title: 'Call the bank' });
    const views = dataOf(await call('list_views'))['views'] as {
      builtin: boolean;
      fields: { name: string };
      counts: unknown;
    }[];
    expect(views.every((v) => v.builtin)).toBe(true);
    expect(views.find((v) => v.fields.name === 'Inbox')?.counts).toEqual({ rest: 1, someday: 0 });
  });

  it('[AGENT-03] list_properties and list_tags: the catalogue, its count first', async () => {
    const { t, call } = await account();
    await t.task({ title: 'Call the bank', tags: ['errands'] });
    const props = await call('list_properties');
    expect((dataOf(props)['properties'] as { key: string }[]).map((p) => p.key)).toContain('priority');
    const tags = await call('list_tags');
    expect(dataOf(tags)).toEqual({ tags: [{ tag: 'errands', tasks: 1, done: 0 }] });
    expect(textOf(tags).startsWith(`1 tag.\n${PERSON_DATA_TEXT}\n`)).toBe(true);
  });

  it('[AGENT-03] [AGENT-35] list_trash: newest first, paged, a stale cursor refused as input', async () => {
    const { t, call } = await account();
    const ids = [];
    for (const title of ['One', 'Two', 'Three']) ids.push(await t.task({ title }));
    for (const id of ids) await trashed(t, id);
    const first = await call('list_trash', { limit: 2 });
    expect(dataOf(first)).toMatchObject({ total: 3, more: 1 });
    expect(textOf(first).split('\n').slice(0, 2)).toEqual([
      '3 tasks in the Trash.',
      `1 more: call again with cursor "${String(dataOf(first)['cursor'])}", or narrow what you ask for.`,
    ]);
    const rest = await call('list_trash', { cursor: dataOf(first)['cursor'] });
    expect(dataOf(rest)).toMatchObject({ total: 3, more: 0, cursor: null });
    const stale = await call('list_trash', { cursor: 'gone' });
    expect(stale).toMatchObject({ refused: 'input', result: { isError: true } });
    expect(textOf(stale)).toBe(STALE_CURSOR_TEXT);
  });

  it('[AGENT-15] without a home time zone, list_views and list_trash refuse in its words; the rest answer', async () => {
    const { call } = await account(null);
    for (const name of ['list_views', 'list_trash']) {
      const a = await call(name);
      expect(a).toMatchObject({ refused: 'home-zone', result: { isError: true } });
      expect(textOf(a)).toBe(HOME_ZONE_NEEDED_TEXT);
    }
    for (const name of ['get_context', 'list_properties', 'list_tags'])
      expect((await call(name)).refused).toBeUndefined();
    expect(dataOf(await call('get_context'))).toMatchObject({ today: null, zone: null });
  });
});
