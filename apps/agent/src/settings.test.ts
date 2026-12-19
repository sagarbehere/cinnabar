import { DAY_MS } from '@cinnabar/core/agent';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PORT,
  NEW_SETTINGS,
  readSettings,
  settingsText,
  withListed,
  withUpdates,
  withWebApp,
  withoutOldRemoved,
  withTokenAdded,
  withTokenChanged,
  type SettingsFile,
  type TokenEntry,
} from './settings';
import { tokenEntry } from './testing';

const HASH = 'a'.repeat(64);
const token = (o: Partial<TokenEntry> = {}): TokenEntry => tokenEntry('Hermes', { id: 't1', hash: HASH, ...o });
const read = (stored: unknown): SettingsFile => readSettings(JSON.stringify(stored)) as SettingsFile;

describe('[AGENT-31] the settings file', () => {
  it('[AGENT-31] reads a new installation’s settings', () => {
    expect(read(NEW_SETTINGS).read).toEqual({
      name: null,
      relay: null,
      port: DEFAULT_PORT,
      hosts: [],
      origins: [],
      tokens: [],
      updates: true,
      webApp: null,
    });
  });

  it('[AGENT-31] can’t be read at all when it isn’t a JSON object, and says so without its text', () => {
    expect(readSettings('{"tokens": [')).toEqual({ problem: 'settings.json isn’t JSON.' });
    expect(readSettings('[]')).toEqual({ problem: 'settings.json doesn’t hold an object.' });
  });

  it('[AGENT-31] skips a token it can’t read, which then allows nothing, and keeps a preset as stored', () => {
    const tokens = [
      token(),
      token({ id: 't2', preset: 'curator' }), // a newer version's preset: read as stored, core refuses it
      { ...token({ id: 't3' }), ceiling: 0 },
      { ...token({ id: 't4' }), hash: 'not a hash' },
      { ...token({ id: 't5' }), remote: 'yes' },
      { ...token({ id: 't6' }), hash: null, removed: '' },
      'a string',
    ];
    const file = read({ tokens });
    expect(file.read.tokens.map((t) => [t.id, t.preset])).toEqual([
      ['t1', 'look'],
      ['t2', 'curator'],
    ]);
    expect(file.unreadable).toEqual(['t3', 't4', 't5', 't6', 'entry 7']); // by id, else by place
  });

  it('[AGENT-31] reads a removed token as removed, with no hash', () => {
    const removed = token({ hash: null, removed: '2026-12-07T11:00:00.000Z' });
    expect(read({ tokens: [removed] }).read.tokens).toEqual([removed]);
  });

  it('[AGENT-31] keeps every entry and field it can’t read when a token is added or changed', () => {
    const unknown = { id: 'newer', shape: 'from a newer version' };
    const stored = { ...NEW_SETTINGS, future: { x: 1 }, tokens: [unknown, { ...token(), scopes: ['x'] }] };
    const changed = withTokenChanged(withTokenAdded(stored, token({ id: 't9', name: 'Claude' })), 't1', {
      ceiling: 7,
    });
    expect(changed).toEqual({
      ...stored,
      tokens: [unknown, { ...token(), scopes: ['x'], ceiling: 7 }, token({ id: 't9', name: 'Claude' })],
    });
    expect(read(JSON.parse(settingsText(changed))).stored).toEqual(changed);
  });

  it('[AGENT-25] drops a removed token a day after its removal, and nothing else', () => {
    const now = Date.parse('2026-12-08T12:00:00.000Z');
    const tokens = [
      token(),
      token({ id: 'old', hash: null, removed: '2026-12-07T11:59:59.000Z' }),
      token({ id: 'recent', hash: null, removed: '2026-12-07T12:00:00.000Z' }),
      token({ id: 'no time', hash: null, removed: 'yesterday' }), // a time this version can't read: kept as found
      { id: 'unreadable' },
    ];
    expect((withoutOldRemoved({ tokens }, now, DAY_MS)['tokens'] as { id: string }[]).map((t) => t.id)).toEqual([
      't1',
      'recent',
      'no time',
      'unreadable',
    ]);
  });

  it('[AGENT-31] changes only the entry it reads with that id, never an unreadable one sharing it', () => {
    const unreadable = { ...token(), ceiling: 'lots' };
    const stored = { tokens: [unreadable, token()] };
    expect(withTokenChanged(stored, 't1', { ceiling: 5 })['tokens']).toEqual([unreadable, token({ ceiling: 5 })]);
  });
});

describe('[AGENT-19] the listed hosts and origins', () => {
  it('[AGENT-19] a host is added once, in lower case, and removed; whatever else the list holds is kept', () => {
    const stored = { hosts: ['a.example.com', 42] };
    const added = withListed(stored, 'hosts', 'Agent.Example.com', true);
    expect(added['hosts']).toEqual(['a.example.com', 42, 'agent.example.com']);
    expect(withListed(added, 'hosts', 'agent.example.com', true)['hosts']).toEqual(added['hosts']);
    expect(withListed(added, 'hosts', 'AGENT.example.com', false)['hosts']).toEqual(['a.example.com', 42]);
    expect(withListed({}, 'origins', 'https://claude.ai', true)).toEqual({ origins: ['https://claude.ai'] });
  });
});

describe('[AGENT-46] the check for a newer agent', () => {
  it('[AGENT-46] is on unless turned off; a value it can’t read asks nothing, as a field it can’t read allows nothing', () => {
    expect(read({}).read.updates).toBe(true);
    expect(read(withUpdates({}, false)).read.updates).toBe(false);
    expect(read(withUpdates(withUpdates({}, false), true)).read.updates).toBe(true);
    for (const unreadable of ['off', 'on', 0, 1, null, { daily: true }])
      expect(read({ updates: unreadable }).read.updates).toBe(false);
  });

  it('[AGENT-46] turning it off keeps everything else as found', () => {
    const stored = { port: 5000, tokens: [{ id: 'a newer version’s' }], later: { x: 1 } };
    expect(withUpdates(stored, false)).toEqual({ ...stored, updates: false });
  });
});

describe('[AGENT-49] the web app’s address', () => {
  it('[AGENT-49] none unless told; one that isn’t an origin (a hand edit) reads as none, so no address is made from it', () => {
    expect(read({}).read.webApp).toBeNull();
    expect(read(withWebApp({}, 'https://tasks.example.com')).read.webApp).toBe('https://tasks.example.com');
    for (const unreadable of ['tasks.example.com', 'https://tasks.example.com/', 'https://x.example/app', 42, ''])
      expect(read({ webApp: unreadable }).read.webApp).toBeNull();
  });

  it('[AGENT-49] set and forgotten, everything else kept as found', () => {
    const stored = { port: 5000, tokens: [{ id: 'a newer version’s' }], later: { x: 1 } };
    const set = withWebApp(stored, 'https://tasks.example.com');
    expect(set).toEqual({ ...stored, webApp: 'https://tasks.example.com' });
    expect(withWebApp(set, null)).toEqual(stored);
  });
});
