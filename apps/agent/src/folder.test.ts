import { chmodSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { agentFolder, prepareFolder, writePrivateFile } from './folder';

const uid = process.getuid!();
/** A folder removed when the test ends (ADR 163): the app's tests take none from `tests/`. */
function testDir(name: string): string {
  const dir = tempDir(name);
  onTestFinished(() => dir[Symbol.dispose]());
  return dir.path;
}
const mode = (path: string) => statSync(path).mode & 0o777;

describe('[AGENT-32] the installation’s folder', () => {
  it('[AGENT-32] is the one given, else the environment’s, else the platform’s per-user data folder', () => {
    const env = { CINNABAR_AGENT_DIR: '/srv/agent', XDG_DATA_HOME: '/x' };
    expect(agentFolder('/given', { platform: 'linux', home: '/home/p', env })).toBe('/given');
    expect(agentFolder(undefined, { platform: 'linux', home: '/home/p', env })).toBe('/srv/agent');
    expect(agentFolder(undefined, { platform: 'linux', home: '/home/p', env: { XDG_DATA_HOME: '/x' } })).toBe(
      '/x/cinnabar-agent',
    );
    expect(agentFolder(undefined, { platform: 'linux', home: '/home/p', env: { XDG_DATA_HOME: '' } })).toBe(
      '/home/p/.local/share/cinnabar-agent',
    );
    expect(agentFolder(undefined, { platform: 'darwin', home: '/Users/p', env: {} })).toBe(
      '/Users/p/Library/Application Support/Cinnabar Agent',
    );
  });

  it('[AGENT-32] is made readable by its user alone, parents included', () => {
    const dir = join(testDir('agent-folder'), 'a', 'b');
    prepareFolder(dir, uid);
    expect(mode(dir)).toBe(0o700);
  });

  it('[AGENT-32] is refused when others may use it, or another user owns it, or it isn’t a folder', () => {
    const root = testDir('agent-folder');
    const open = join(root, 'open');
    mkdirSync(open);
    chmodSync(open, 0o750);
    expect(() => prepareFolder(open, uid)).toThrow(/Others can use/);
    chmodSync(open, 0o700);
    expect(() => prepareFolder(open, uid)).not.toThrow();
    expect(() => prepareFolder(open, uid + 1)).toThrow(/belongs to another user/);
    const file = join(root, 'file');
    writeFileSync(file, '');
    expect(() => prepareFolder(file, uid)).toThrow(/isn’t a folder/);
  });
});

describe('[AGENT-32] a file the agent writes', () => {
  it('[AGENT-32] is readable by its user alone, written whole over the old one, leaving no temporary file', () => {
    const dir = testDir('agent-file');
    const path = join(dir, 'settings.json');
    writeFileSync(path, 'old', { mode: 0o644 });
    writePrivateFile(path, 'new');
    expect([readFileSync(path, 'utf8'), mode(path), readdirSync(dir)]).toEqual(['new', 0o600, ['settings.json']]);
  });

  it('[AGENT-32] leaves the old file and no temporary one when it can’t be put in place', () => {
    const dir = testDir('agent-file');
    const path = join(dir, 'taken');
    mkdirSync(path); // a folder in its place: the rename fails
    expect(() => writePrivateFile(path, 'new')).toThrow();
    expect(readdirSync(dir)).toEqual(['taken']);
  });
});
