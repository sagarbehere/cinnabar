import { describe, expect, it } from 'vitest';
import { checkAccess, hostProblem, originProblem } from './access';
import { readSettings, type AgentSettings, type SettingsFile, type TokenEntry } from './settings';
import { hashSecret } from './tokens';

const PORT = 4791;
const token = (name: string, remote: boolean, o: Partial<TokenEntry> = {}): TokenEntry => ({
  id: `id-${name}`,
  name,
  preset: 'look',
  ceiling: 100,
  remote,
  hash: hashSecret(`cin_${name}`),
  created: '2026-12-07T10:00:00.000Z',
  removed: null,
  ...o,
});
const settings: AgentSettings = {
  ...(readSettings('{}') as SettingsFile).read,
  hosts: ['agent.example.com'],
  origins: ['https://claude.ai'],
  tokens: [
    token('local', false),
    token('remote', true),
    token('gone', true, { hash: null, removed: '2026-12-07T11:00:00.000Z' }),
  ],
};
const bearer = (name: string) => `Bearer cin_${name}`;
const outcome = (
  headers: { host?: string; origin?: string; authorization?: string },
  s: AgentSettings | null = settings,
) => {
  const r = checkAccess(headers, s, PORT);
  return 'token' in r ? r.token.name : `${r.status} ${r.reason}`;
};

describe('[AGENT-19] who may call the service', () => {
  it.each([
    ['this machine, with a token', { host: `127.0.0.1:${PORT}`, authorization: bearer('local') }, 'local'],
    ['localhost, any case', { host: `LocalHost:${PORT}`, authorization: bearer('local') }, 'local'],
    ['a remote token on this machine', { host: `127.0.0.1:${PORT}`, authorization: bearer('remote') }, 'remote'],
    ['a listed host, remote token', { host: 'agent.example.com', authorization: bearer('remote') }, 'remote'],
    ['a listed host on 443, any case', { host: 'Agent.Example.com:443', authorization: bearer('remote') }, 'remote'],
    [
      'a listed origin',
      { host: `127.0.0.1:${PORT}`, origin: 'https://claude.ai', authorization: bearer('local') },
      'local',
    ],
    ['no token', { host: `127.0.0.1:${PORT}` }, '401 token'],
    ['an unknown token', { host: `127.0.0.1:${PORT}`, authorization: 'Bearer cin_nobody' }, '401 token'],
    ['a removed token', { host: `127.0.0.1:${PORT}`, authorization: bearer('gone') }, '401 token'],
    ['not a bearer token', { host: `127.0.0.1:${PORT}`, authorization: 'Basic cin_local' }, '401 token'],
    ['no host', { authorization: bearer('local') }, '421 host'],
    ['this machine on another port', { host: '127.0.0.1:80', authorization: bearer('local') }, '421 host'],
    ['this machine with no port', { host: 'localhost', authorization: bearer('local') }, '421 host'],
    ['IPv6 loopback (the service isn’t there)', { host: `[::1]:${PORT}`, authorization: bearer('local') }, '421 host'],
    ['a host not listed (DNS rebinding)', { host: `evil.example:${PORT}`, authorization: bearer('local') }, '421 host'],
    ['a listed host with a trailing dot', { host: 'agent.example.com.', authorization: bearer('remote') }, '421 host'],
    ['a listed host on another port', { host: 'agent.example.com:8443', authorization: bearer('remote') }, '421 host'],
    [
      'an origin not listed',
      { host: `127.0.0.1:${PORT}`, origin: 'https://evil.example', authorization: bearer('local') },
      '403 origin',
    ],
    [
      'a listed origin with a slash',
      { host: `127.0.0.1:${PORT}`, origin: 'https://claude.ai/', authorization: bearer('local') },
      '403 origin',
    ],
    ['a listed host, local token', { host: 'agent.example.com', authorization: bearer('local') }, '403 remote'],
  ])('[AGENT-19] %s', (_, headers, expected) => {
    expect(outcome(headers)).toBe(expected);
  });

  it('[AGENT-19] refuses every request while the settings can’t be read', () => {
    expect(outcome({ host: `127.0.0.1:${PORT}`, authorization: bearer('local') }, null)).toBe('503 settings');
  });

  it('[AGENT-19] lists a host as a public name alone, and an origin as browsers send it', () => {
    expect(hostProblem('agent.example.com')).toBeNull();
    for (const bad of [
      'https://agent.example.com',
      'agent.example.com:443',
      'agent.example.com.',
      'localhost',
      'agent',
      '',
    ])
      expect(hostProblem(bad), bad).not.toBeNull();
    expect(originProblem('https://claude.ai')).toBeNull();
    expect(originProblem('http://localhost:5173')).toBeNull();
    for (const bad of [
      'https://claude.ai/',
      'https://Claude.ai',
      'claude.ai',
      'https://claude.ai/path',
      'https://claude.ai.',
    ])
      expect(originProblem(bad), bad).not.toBeNull();
  });
});
