import { describe, expect, it } from 'vitest';
import { aboutRows, BUILT_WITH, builtWithText, linkAddress, openSourceCount } from './about';

describe('Help → About’s list (ADR 235)', () => {
  it('[UI-117] Licence first, then Source code, Support and Website, each with its address in short: no scheme, www or closing slash', () => {
    const links = {
      source: 'https://github.com/example/todo',
      website: 'https://www.example.org/',
      support: 'help@example.org',
    };
    expect(aboutRows(links)).toEqual([
      { command: 'help.licence', value: 'AGPL 3.0 + exception' },
      { command: 'help.source', value: 'github.com/example/todo' },
      { command: 'help.support', value: 'help@example.org' },
      { command: 'help.website', value: 'example.org' },
    ]);
    expect([linkAddress(links, 'source'), linkAddress(links, 'support'), linkAddress(links, 'website')]).toEqual([
      'https://github.com/example/todo',
      'mailto:help@example.org',
      'https://www.example.org/',
    ]);
  });

  it('[UI-117] a link the project hasn’t is no row, and opens nothing; the licence is always there', () => {
    const none = { source: null, website: null, support: null };
    expect(aboutRows(none).map((r) => r.command)).toEqual(['help.licence']);
    expect(aboutRows({ ...none, website: 'https://example.org' }).map((r) => r.command)).toEqual([
      'help.licence',
      'help.website',
    ]);
    expect(linkAddress(none, 'support')).toBeNull();
  });

  it('[UI-117] Built with reads each project and its licence, in order', () => {
    expect(builtWithText(BUILT_WITH.slice(0, 2))).toBe('Evolu (MIT) · SQLite (public domain)');
    expect(BUILT_WITH.map((b) => b.name)).toEqual([
      'Evolu',
      'SQLite',
      'Vue',
      'Tauri',
      'Newsreader, Instrument Sans and JetBrains Mono',
    ]);
  });

  it('[UI-117] All open-source licences counts each package once, with two licence files or none', () => {
    const p = (name: string) => ({ name, version: '1.0.0', licence: 'MIT', copyright: [] });
    const list = {
      groups: [
        { text: 'MIT', packages: [p('a'), p('b')] },
        { text: 'Apache', packages: [p('a')] },
      ],
      unfiled: [p('c')],
    };
    expect(openSourceCount(list)).toBe('3 packages, 2 licence texts.');
    expect(openSourceCount({ groups: [{ text: 'MIT', packages: [p('a')] }], unfiled: [] })).toBe(
      '1 package, 1 licence text.',
    );
  });
});
