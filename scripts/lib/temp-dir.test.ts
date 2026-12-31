import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { deadRunFolders, isRunning, runFolderPid, startTestRun, tempDir, tempDirWithin } from './temp-dir';

/** The pid of a process that has exited. */
const exitedPid = (): number => {
  const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  return Number(r.stdout);
};

describe('temporary folders (ADR 163)', () => {
  it('tempDir makes cinnabar-<name>-* in the temporary folder and removes it, with what it holds, when disposed', () => {
    const made = (): string => {
      using dir = tempDir('probe');
      expect(dirname(dir.path)).toBe(tmpdir());
      expect(basename(dir.path)).toMatch(/^cinnabar-probe-/);
      mkdirSync(join(dir.path, 'a'));
      writeFileSync(join(dir.path, 'a', 'b'), 'x');
      return dir.path;
    };
    expect(existsSync(made())).toBe(false);
  });

  it('tempDirWithin makes its folder in the temporary folder when the path fits, else in /tmp; removed when disposed', () => {
    const fits = Buffer.byteLength(join(tmpdir(), 'cinnabar-probe-XXXXXX'));
    for (const [max, parent] of [
      [fits, tmpdir()],
      [fits - 1, '/tmp'],
    ] as const) {
      const made = (): string => {
        using dir = tempDirWithin('probe', max);
        expect(dirname(dir.path)).toBe(parent);
        expect(basename(dir.path)).toMatch(/^cinnabar-probe-/);
        return dir.path;
      };
      expect(existsSync(made())).toBe(false);
    }
  });

  it('a run folder names its process; a run folder whose process is gone is dead, a running one and other folders are not', () => {
    expect(runFolderPid('cinnabar-run-4242-AbC123')).toBe(4242);
    expect(runFolderPid('cinnabar-tier-lock-AbC123')).toBeNull();
    expect(runFolderPid('playwright_chromiumdev_profile-x')).toBeNull();
    const folders = [
      'cinnabar-run-1-a',
      'cinnabar-run-2-b',
      `cinnabar-run-${process.pid}-c`,
      'cinnabar-probe-d',
      'other',
    ];
    expect(deadRunFolders(folders, (pid) => pid === 2)).toEqual(['cinnabar-run-1-a']);
    expect(isRunning(process.pid)).toBe(true);
    expect(isRunning(exitedPid())).toBe(false);
    expect(() => isRunning(Number.NaN)).toThrow(); // not a process at all: never read as "gone"
  });

  it('a run points the temporary folder at its own until it finishes, then puts it back and removes it', () => {
    const outer = tmpdir();
    const finish = startTestRun();
    const dir = tmpdir();
    expect(dirname(dir)).toBe(outer);
    expect(runFolderPid(basename(dir))).toBe(process.pid);
    expect([process.env.TMP, process.env.TEMP]).toEqual([dir, dir]);
    finish();
    expect(tmpdir()).toBe(outer);
    expect(existsSync(dir)).toBe(false);
  });

  it('a run that leaves anything but a tool’s cache fails, naming it, and leaves nothing', () => {
    const finish = startTestRun();
    const dir = tmpdir();
    mkdirSync(join(dir, 'playwright_chromiumdev_profile-x'));
    writeFileSync(join(dir, 'stray.txt'), 'x');
    for (const cache of ['tsx-501', 'tsx-cache-501', 'node-compile-cache']) mkdirSync(join(dir, cache)); // tools' caches: not debris
    expect(finish).toThrow(
      /left 2 in its temporary folder \(ADR 163\), removed now: playwright_chromiumdev_profile-x, stray\.txt$/,
    );
    expect(existsSync(dir)).toBe(false);
  });

  it('a run removes the folder a killed run left, and keeps a running one’s', () => {
    const killed = join(tmpdir(), `cinnabar-run-${exitedPid()}-killed`);
    const running = join(tmpdir(), `cinnabar-run-${process.ppid}-running`);
    mkdirSync(join(killed, 'playwright_chromiumdev_profile-x'), { recursive: true });
    mkdirSync(running);
    onTestFinished(() => rmSync(running, { recursive: true }));
    startTestRun()();
    expect([existsSync(killed), existsSync(running)]).toEqual([false, true]);
  });
});
