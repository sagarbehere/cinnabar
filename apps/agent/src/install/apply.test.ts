import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { tempDir } from '../../../../scripts/lib/temp-dir';
import { applyPlan, StepFailed } from './apply';
import { installArgs, type InstallStep } from './steps';

/** A folder removed when the test ends. */
function testDir(name: string): string {
  const dir = tempDir(name);
  onTestFinished(() => dir[Symbol.dispose]());
  return dir.path;
}

/** A machine that records what it ran; `answers`, a command's successes in turn (then failures), and the pauses. */
const run = (answers: boolean[] = []) => {
  const ran: string[] = [];
  const said: string[] = [];
  const paused: number[] = [];
  return {
    ran,
    said,
    paused,
    o: {
      machine: {
        run: (argv: readonly string[]) => void ran.push(argv.join(' ')),
        succeeds: (argv: readonly string[]) => {
          ran.push(`asked: ${argv.join(' ')}`);
          return answers.shift() ?? false;
        },
        pause: (ms: number) => void paused.push(ms),
      },
      say: (l: string) => void said.push(l),
    },
  };
};

describe('[AGENT-43] doing an install’s steps', () => {
  it('[AGENT-43] does each step in order: folders with their modes, copies, moves, removals, files written whole', () => {
    const dir = testDir('install-apply');
    mkdirSync(join(dir, 'download/app'), { recursive: true });
    writeFileSync(join(dir, 'download/app/a.mjs'), 'x');
    const r = run();
    const steps: InstallStep[] = [
      { kind: 'folder', path: join(dir, 'program.new'), mode: 0o755 },
      { kind: 'copy', from: join(dir, 'download/app'), to: join(dir, 'program.new/app') },
      { kind: 'move', from: join(dir, 'program.new'), to: join(dir, 'program') },
      { kind: 'write', path: join(dir, 'unit'), text: 'u', mode: 0o644 },
      { kind: 'folder', path: join(dir, 'data'), mode: 0o700, owner: 'agent' },
      { kind: 'remove', path: join(dir, 'nothing-there') },
      { kind: 'run', argv: ['systemctl', 'restart', 'x'] },
      { kind: 'say', text: 'Done.' },
    ];
    applyPlan(steps, { dryRun: false, ...r.o });
    expect(readFileSync(join(dir, 'program/app/a.mjs'), 'utf8')).toBe('x');
    expect(existsSync(join(dir, 'program.new'))).toBe(false);
    expect([statSync(join(dir, 'unit')).mode & 0o777, statSync(join(dir, 'data')).mode & 0o777]).toEqual([
      0o644, 0o700,
    ]);
    expect(r.ran).toEqual([`chown agent:agent ${join(dir, 'data')}`, 'systemctl restart x']);
    expect(r.said).toEqual(['Done.']);
  });

  it('[AGENT-43] a folder of the person’s own keeps its mode; the install’s own get theirs', () => {
    const dir = testDir('install-folder');
    mkdirSync(join(dir, 'bin'), { mode: 0o700 });
    mkdirSync(join(dir, 'ours'), { mode: 0o777 });
    applyPlan(
      [
        { kind: 'folder', path: join(dir, 'bin'), mode: 0o755, keepMode: true },
        { kind: 'folder', path: join(dir, 'ours'), mode: 0o700 },
        { kind: 'folder', path: join(dir, 'new'), mode: 0o755, keepMode: true },
      ],
      { dryRun: false, ...run().o },
    );
    expect(['bin', 'ours', 'new'].map((f) => statSync(join(dir, f)).mode & 0o777)).toEqual([0o700, 0o700, 0o755]);
  });

  it('[AGENT-43] decides a conditional step when it is reached, so a forget before it counts', () => {
    const dir = testDir('install-if');
    writeFileSync(join(dir, 'phrase'), 'p');
    const r = run();
    const branch: InstallStep = {
      kind: 'ifMissing',
      path: join(dir, 'phrase'),
      then: [{ kind: 'say', text: 'gone' }],
      otherwise: [{ kind: 'say', text: 'kept' }],
    };
    applyPlan([{ kind: 'remove', path: join(dir, 'phrase') }, branch], { dryRun: false, ...r.o });
    applyPlan([branch], { dryRun: false, ...r.o });
    expect(r.said).toEqual(['gone', 'gone']);
  });

  it('[AGENT-43] stops at the first step that fails, saying which and how far it got; a dry run does nothing', () => {
    const dir = testDir('install-fail');
    const r = run();
    const steps: InstallStep[] = [
      { kind: 'say', text: 'one' },
      { kind: 'move', from: join(dir, 'missing'), to: join(dir, 'there') },
      { kind: 'say', text: 'never' },
    ];
    expect(() => applyPlan(steps, { dryRun: false, ...r.o })).toThrow(
      `move: ${join(dir, 'missing')} → ${join(dir, 'there')} failed after 1 of 3 steps:`,
    );
    expect(r.said).toEqual(['one']);
    const dry = run();
    applyPlan(
      [
        { kind: 'remove', path: dir },
        { kind: 'run', argv: ['userdel', 'x'] },
      ],
      { dryRun: true, ...dry.o },
    );
    expect(existsSync(dir)).toBe(true);
    expect(dry.ran).toEqual([]);
    expect(dry.said).toEqual(['It would do this, and has done nothing:', `  remove: ${dir}`, '  run: userdel x']);
  });

  it('[AGENT-47] a file expected as read or as written: a change since, or a file there or gone, fails without its text', () => {
    const dir = testDir('install-expect');
    const file = join(dir, 'config.json');
    const r = run();
    const expecting = (text: string | null): InstallStep[] => [
      { kind: 'expect', path: file, text, as: 'read' },
      { kind: 'write', path: file, text: 'new', mode: 0o600 },
      { kind: 'expect', path: file, text: 'new', as: 'written' },
    ];
    applyPlan(expecting(null), { dryRun: false, ...r.o }); // none there, as read
    expect(readFileSync(file, 'utf8')).toBe('new');
    writeFileSync(file, 'changed by another program: secret');
    let failed: unknown;
    try {
      applyPlan(expecting('new'), { dryRun: false, ...r.o });
    } catch (error) {
      failed = error;
    }
    expect(failed).toBeInstanceOf(StepFailed);
    expect((failed as StepFailed).done).toBe(0);
    expect((failed as StepFailed).message).toBe(
      `check: ${file} is as read failed after 0 of 3 steps: another program changed it since it was read: nothing of it was written.`,
    );
    expect(readFileSync(file, 'utf8')).toBe('changed by another program: secret'); // not written over
    expect(() => applyPlan(expecting(null), { dryRun: false, ...r.o })).toThrow('is as read failed'); // one there now
  });

  it('[AGENT-43] reads its arguments: install unless told, --dry-run, nothing else', () => {
    expect(installArgs([])).toEqual({ command: 'install', dryRun: false });
    expect(installArgs(['--dry-run'])).toEqual({ command: 'install', dryRun: true });
    expect(installArgs(['uninstall', '--dry-run'])).toEqual({ command: 'uninstall', dryRun: true });
    expect(installArgs(['remove'])).toEqual({ problem: 'There’s no command “remove”: install or uninstall.' });
    expect(installArgs(['install', '--force'])).toEqual({ problem: 'install takes only --dry-run, not --force.' });
  });

  it('[AGENT-43] a wait asks until the command fails, half a second apart; past its time it fails', () => {
    const step: InstallStep = { kind: 'waitUntilFails', argv: ['launchctl', 'print', 'gui/501/x'], seconds: 2 };
    const ending = run([true, true]); // listed twice, then gone
    applyPlan([step, { kind: 'say', text: 'next' }], { ...ending.o, dryRun: false });
    expect(ending.ran).toEqual(Array(3).fill('asked: launchctl print gui/501/x'));
    expect(ending.paused).toEqual([500, 500]);
    expect(ending.said).toEqual(['next']);
    const never = run(Array(10).fill(true));
    expect(() => applyPlan([step], { ...never.o, dryRun: false })).toThrow(
      'wait, at most 2 s, until this fails: launchctl print gui/501/x failed after 0 of 1 steps: still so after 2 s.',
    );
    expect(never.paused).toHaveLength(4);
    expect(never.ran).toHaveLength(5); // asked once more at the end: a process that ended in the last pause passes
    const atTheEnd = run(Array(4).fill(true));
    applyPlan([step], { ...atTheEnd.o, dryRun: false }); // ended during the last pause: found by the last ask
    expect(atTheEnd.ran).toHaveLength(5);
  });
});
