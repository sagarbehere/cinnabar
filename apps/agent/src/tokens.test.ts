import { describe, expect, it } from 'vitest';
import {
  readSettings,
  settingsText,
  withTokenAdded,
  withTokenChanged,
  type AgentSettings,
  type SettingsFile,
  type TokenEntry,
} from './settings';
import { addToken, changeToken, hashSecret, removeToken, tokenOf, tokenToUndo } from './tokens';
import { tokenEntry } from './testing';

const NOW = '2026-12-07T10:00:00.000Z';
const empty = (readSettings('{}') as SettingsFile).read;
const withTokens = (...tokens: TokenEntry[]): AgentSettings => ({ ...empty, tokens });
const added = (
  settings: AgentSettings,
  name: string,
  preset = 'look',
  o: { ceiling?: string; remote?: boolean } = {},
) => {
  const r = addToken(settings, { name, preset, ceiling: o.ceiling, remote: o.remote ?? false }, NOW);
  if ('problem' in r) throw new Error(r.problem);
  return r;
};

describe('[AGENT-31] tokens', () => {
  it('[AGENT-31] a new token’s secret is shown once and kept only as its hash, with its preset and the default ceiling', () => {
    const { entry, secret } = added(empty, ' Hermes ', 'Assistant');
    expect(secret).toMatch(/^cin_[A-Za-z0-9_-]{43}$/);
    expect(entry).toMatchObject({ name: 'Hermes', preset: 'assistant', ceiling: 100, remote: false, removed: null });
    expect(entry.hash).toBe(hashSecret(secret));
    expect(JSON.stringify(entry)).not.toContain(secret);
    expect(added(empty, 'Hermes').secret).not.toBe(secret);
  });

  it('[AGENT-31] a token needs a preset it knows, a name of its own and a whole ceiling', () => {
    const settings = withTokens(added(empty, 'Hermes').entry);
    const problem = (name: string, preset: string, ceiling?: string) =>
      (addToken(settings, { name, preset, ceiling, remote: false }, NOW) as { problem?: string }).problem;
    expect(problem('Claude', 'everything')).toBe('A preset is one of Look, Capture, Assistant, Organiser.');
    expect(problem('HERMES', 'look')).toBe('A token is already called “HERMES”.');
    expect(problem('agent:x', 'look')).toBe('Names starting with “agent:” are kept for AI agents.');
    expect(problem('Claude', 'look', '0')).toBe('A ceiling is a whole number of tasks, 1 or more.');
    expect(added(settings, 'Claude', 'organiser', { ceiling: '40', remote: true }).entry).toMatchObject({
      ceiling: 40,
      remote: true,
    });
  });

  it('[AGENT-31] a request’s secret finds its live token, and nothing else does', () => {
    const hermes = added(empty, 'Hermes');
    const claude = added(withTokens(hermes.entry), 'Claude');
    const settings = withTokens(hermes.entry, claude.entry);
    expect(tokenOf(settings, hermes.secret)?.name).toBe('Hermes');
    expect(tokenOf(settings, claude.secret)?.name).toBe('Claude');
    expect(tokenOf(settings, `${hermes.secret}x`)).toBeNull();
    expect(tokenOf(settings, '')).toBeNull();
  });

  it('[AGENT-31] [AGENT-25] a removed token is refused, and its name can be given to a new one', () => {
    const hermes = added(empty, 'Hermes');
    const edit = removeToken(withTokens(hermes.entry), 'hermes', NOW);
    if ('problem' in edit) throw new Error(edit.problem);
    expect(edit).toEqual({ id: hermes.entry.id, name: 'Hermes', patch: { hash: null, removed: NOW } }); // its name as stored
    const removed = withTokens({ ...hermes.entry, ...edit.patch });
    expect(tokenOf(removed, hermes.secret)).toBeNull();
    expect(removeToken(removed, 'Hermes', NOW)).toEqual({ problem: 'No token is called “Hermes”.' });
    expect(added(removed, 'Hermes').entry.name).toBe('Hermes');
  });

  it('[AGENT-31] `token set` changes only what it is asked, by the same rules', () => {
    const hermes = added(empty, 'Hermes').entry;
    const settings = withTokens(hermes);
    expect(changeToken(settings, 'Hermes', { ceiling: '250' })).toEqual({ id: hermes.id, patch: { ceiling: 250 } });
    expect(changeToken(settings, 'Hermes', { preset: 'Capture', remote: true })).toEqual({
      id: hermes.id,
      patch: { preset: 'capture', remote: true },
    });
    expect(changeToken(settings, 'Hermes', { ceiling: 'lots' })).toEqual({
      problem: 'A ceiling is a whole number of tasks, 1 or more.',
    });
    expect(changeToken(settings, 'Claude', {})).toEqual({ problem: 'No token is called “Claude”.' });
  });

  it('[AGENT-31] an entry the agent can’t read allows nothing, and survives another token’s removal written back', () => {
    const hermes = added(empty, 'Hermes');
    const claude = added(withTokens(hermes.entry), 'Claude');
    const newer = { ...claude.entry, remote: 'only on Tuesdays' }; // a newer version's form: its secret must not work
    let stored = withTokenAdded(withTokenAdded({}, hermes.entry), newer as unknown as TokenEntry);
    const file = () => readSettings(settingsText(stored)) as SettingsFile;
    expect(tokenOf(file().read, claude.secret)).toBeNull();
    const edit = removeToken(file().read, 'Hermes', NOW);
    if ('problem' in edit) throw new Error(edit.problem);
    stored = withTokenChanged(stored, edit.id, edit.patch);
    expect(file().stored['tokens']).toEqual([{ ...hermes.entry, hash: null, removed: NOW }, newer]);
    expect([tokenOf(file().read, hermes.secret), tokenOf(file().read, claude.secret)]).toEqual([null, null]);
  });
});

describe('[AGENT-28] the token cinnabar-agent undo means', () => {
  const entry = (name: string, created: string, removed: string | null = null): TokenEntry =>
    tokenEntry(name, { id: `id-${created}`, preset: 'capture', created, removed, ...(removed ? { hash: null } : {}) });
  const LATER = '2026-12-08T09:00:00.000Z';
  const old = entry('Hermes', '2026-12-06T08:00:00.000Z', '2026-12-08T08:00:00.000Z');
  const live = entry('Hermes', '2026-12-08T08:30:00.000Z');

  it('[AGENT-28] [AGENT-25] the one token of the name, live or removed within a day, named in any case', () => {
    expect(tokenToUndo(withTokens(live), ' hermes ', { now: LATER })).toBe(live);
    expect(tokenToUndo(withTokens(old), 'HERMES', { now: LATER })).toBe(old);
    expect(tokenToUndo(withTokens(old), 'Hermes', { now: '2026-12-09T08:00:00.001Z' })).toEqual({
      problem: 'No token is called “Hermes”.',
    });
    expect(tokenToUndo(withTokens(live), 'Ada', { now: LATER })).toEqual({ problem: 'No token is called “Ada”.' });
  });

  it('[AGENT-28] a name two tokens have had is refused, listing each; --added picks one, or says it matched none', () => {
    const both = withTokens(old, live);
    expect(tokenToUndo(both, 'Hermes', { now: LATER })).toEqual({
      problem:
        'More than one token has been called “Hermes”: added 2026-12-06T08:00:00.000Z, removed 2026-12-08T08:00:00.000Z; added 2026-12-08T08:30:00.000Z. Give --added <time> to pick one.',
    });
    expect(tokenToUndo(both, 'Hermes', { now: LATER, added: old.created })).toBe(old);
    expect(tokenToUndo(both, 'Hermes', { now: LATER, added: live.created })).toBe(live);
    expect(tokenToUndo(both, 'Hermes', { now: LATER, added: '2026-12-01T00:00:00.000Z' })).toEqual({
      problem:
        'No token called “Hermes” was added at 2026-12-01T00:00:00.000Z: added 2026-12-06T08:00:00.000Z, removed 2026-12-08T08:00:00.000Z; added 2026-12-08T08:30:00.000Z.',
    });
  });
});
