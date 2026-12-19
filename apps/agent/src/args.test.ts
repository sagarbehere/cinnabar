import { describe, expect, it } from 'vitest';
import { COMMAND_USAGE, parseArgs } from './args';

describe('[AGENT-31] [AGENT-33] the command line’s arguments', () => {
  it('[AGENT-31] each command with its words and flags, --dir anywhere, a flag’s value after it or after =', () => {
    expect(
      parseArgs(['token', 'add', 'claude', '--preset', 'look', '--ceiling=40', '--remote', '--dir', '/x']),
    ).toEqual({
      dir: '/x',
      command: {
        kind: 'token-add',
        name: 'claude',
        preset: 'look',
        ceiling: '40',
        remote: true,
        out: undefined,
        keychain: false,
        replace: false,
      },
    });
    expect(parseArgs(['--dir=/y', 'token', 'set', 'claude', '--local'])).toEqual({
      dir: '/y',
      command: { kind: 'token-set', name: 'claude', preset: undefined, ceiling: undefined, remote: false },
    });
    expect(parseArgs(['join', '--name', 'Studio', '--phrase-stdin'])).toEqual({
      dir: undefined,
      command: { kind: 'join', name: 'Studio', relay: undefined, phraseFromStdin: true },
    });
    expect(parseArgs(['origin', 'remove', 'https://claude.ai'])).toMatchObject({
      command: { kind: 'listed', list: 'origins', value: 'https://claude.ai', listed: false },
    });
    expect(parseArgs(['forget', '--yes'])).toMatchObject({ command: { kind: 'forget', yes: true } });
  });

  it('[AGENT-46] updates off and updates on, and nothing else of updates', () => {
    expect(parseArgs(['updates', 'off'])).toEqual({ dir: undefined, command: { kind: 'updates', on: false } });
    expect(parseArgs(['updates', 'on', '--dir', '/x'])).toEqual({ dir: '/x', command: { kind: 'updates', on: true } });
    expect(parseArgs(['updates'])).toHaveProperty('problem');
    expect(parseArgs(['updates', 'maybe'])).toHaveProperty('problem');
    expect(COMMAND_USAGE).toEqual(expect.arrayContaining(['updates on', 'updates off']));
  });

  it('[AGENT-31] port set takes the port as one word; its value is checked when it runs', () => {
    expect(parseArgs(['port', 'set', '4800'])).toEqual({ dir: undefined, command: { kind: 'port', value: '4800' } });
    expect(parseArgs(['port', 'set'])).toHaveProperty('problem');
    expect(parseArgs(['port', '4800'])).toHaveProperty('problem');
    expect(COMMAND_USAGE).toContain('port set <port>');
  });

  it('[AGENT-49] web-app set takes the address as one word, checked when it runs; web-app clear forgets it', () => {
    expect(parseArgs(['web-app', 'set', 'https://tasks.example.com'])).toEqual({
      dir: undefined,
      command: { kind: 'web-app', address: 'https://tasks.example.com' },
    });
    expect(parseArgs(['web-app', 'clear'])).toEqual({ dir: undefined, command: { kind: 'web-app', address: null } });
    expect(parseArgs(['web-app', 'set'])).toHaveProperty('problem');
    expect(parseArgs(['web-app'])).toHaveProperty('problem');
    expect(COMMAND_USAGE).toEqual(expect.arrayContaining(['web-app set <address>', 'web-app clear']));
  });

  it('[AGENT-33] never takes the phrase as an argument: join has no flag for it', () => {
    expect(parseArgs(['join', '--name', 'Studio', '--phrase', 'one two three'])).toEqual({
      problem: 'join takes no --phrase.',
    });
  });

  it('refuses a command it doesn’t know, a flag the command doesn’t take or gives twice, a missing value or word', () => {
    expect(parseArgs([])).toEqual({ problem: 'Give a command: try help.' });
    expect(parseArgs(['token'])).toEqual({ problem: 'There’s no command “token”: try help.' });
    expect(parseArgs(['status', '--yes'])).toEqual({ problem: 'status takes no --yes.' });
    expect(parseArgs(['token', 'add', 'a', '--preset', 'look', '--preset', 'capture'])).toEqual({
      problem: '--preset is given twice.',
    });
    expect(parseArgs(['token', 'add', 'a', '--preset'])).toEqual({ problem: '--preset needs a value.' });
    expect(parseArgs(['forget', '--yes=no'])).toEqual({ problem: '--yes takes no value.' });
    expect(parseArgs(['token', 'remove'])).toEqual({ problem: 'token remove takes <name>.' });
    expect(parseArgs(['status', 'now'])).toEqual({ problem: 'status takes no other words.' });
    expect(parseArgs(['status', '--dir'])).toEqual({ problem: '--dir needs a value.' });
    expect(parseArgs(['token', 'set', 'a', '--remote', '--local'])).toEqual({
      problem: 'Give --remote or --local, not both.',
    });
  });

  it('[AGENT-28] undo: an optional n, the token by name, --added and --dry-run; at most one n', () => {
    expect(parseArgs(['undo', '--token', 'Hermes'])).toEqual({
      dir: undefined,
      command: { kind: 'undo', token: 'Hermes', added: undefined, n: undefined, dryRun: false },
    });
    expect(parseArgs(['undo', '3', '--token=Hermes', '--added', '2026-12-08T08:30:00.000Z', '--dry-run'])).toEqual({
      dir: undefined,
      command: { kind: 'undo', token: 'Hermes', added: '2026-12-08T08:30:00.000Z', n: '3', dryRun: true },
    });
    expect(parseArgs(['undo', '3', '4', '--token', 'Hermes'])).toEqual({ problem: 'undo takes [<n>].' });
    expect(parseArgs(['undo', '--dry-run=yes'])).toEqual({ problem: '--dry-run takes no value.' });
    expect(COMMAND_USAGE).toContain('undo [<n>] [--token <token>] [--added <added>] [--dry-run]');
  });

  it('[AGENT-31] the help lists each command with its words and flags', () => {
    expect(COMMAND_USAGE).toContain(
      'token add <name> [--preset <preset>] [--ceiling <ceiling>] [--out <out>] [--remote] [--keychain] [--replace]',
    );
    expect(COMMAND_USAGE).toContain('host add <host>');
    expect(COMMAND_USAGE).toContain('bridge [--token <token>]');
  });

  it('[AGENT-44] [AGENT-31] bridge takes the token by name; token add keeps its secret in one place, the Keychain or --out', () => {
    expect(parseArgs(['bridge', '--token', 'Claude desktop'])).toEqual({
      dir: undefined,
      command: { kind: 'bridge', token: 'Claude desktop' },
    });
    expect(parseArgs(['token', 'add', 'c', '--preset', 'look', '--keychain'])).toMatchObject({
      command: { kind: 'token-add', keychain: true, out: undefined },
    });
    expect(parseArgs(['token', 'add', 'c', '--preset', 'look', '--keychain', '--out', '-'])).toEqual({
      problem: 'Give --out or --keychain, not both.',
    });
  });

  it('[AGENT-31] token add --replace, and status --json for a program', () => {
    expect(parseArgs(['token', 'add', 'c', '--preset', 'look', '--replace', '--out', '-'])).toMatchObject({
      command: { kind: 'token-add', replace: true, out: '-' },
    });
    expect(parseArgs(['status', '--json'])).toEqual({ dir: undefined, command: { kind: 'status', json: true } });
    expect(parseArgs(['status'])).toEqual({ dir: undefined, command: { kind: 'status', json: false } });
  });

  it('[AGENT-47] connect claude-code and connect claude-desktop, each with its token’s flags; no other client', () => {
    expect(
      parseArgs(['connect', 'claude-code', '--preset', 'assistant', '--name', 'cc', '--ceiling', '40', '--replace']),
    ).toEqual({
      dir: undefined,
      command: {
        kind: 'connect',
        client: 'claude-code',
        preset: 'assistant',
        name: 'cc',
        ceiling: '40',
        replace: true,
        dryRun: false,
      },
    });
    // flags before the command's words too, as every command takes them
    expect(parseArgs(['--dry-run', 'connect', 'claude-desktop'])).toEqual({
      dir: undefined,
      command: {
        kind: 'connect',
        client: 'claude-desktop',
        preset: undefined,
        name: undefined,
        ceiling: undefined,
        replace: false,
        dryRun: true,
      },
    });
    expect(parseArgs(['connect', 'hermes'])).toEqual({ problem: 'There’s no command “connect hermes”: try help.' });
    expect(parseArgs(['connect', 'claude-code', '--out', '-'])).toEqual({
      problem: 'connect claude-code takes no --out.',
    });
    expect(COMMAND_USAGE).toContain(
      'connect claude-code [--preset <preset>] [--name <name>] [--ceiling <ceiling>] [--replace] [--dry-run]',
    );
  });
});
