import { describe, expect, it } from 'vitest';
import { comparesSnapshots, measuresBudgets, skippedOn } from './machine-reach';

describe('what a machine can’t run of the full run (ADR 205’s amendment)', () => {
  const STEPS = ['test', 'e2e', 'visual', 'test:rust', 'test:perf', 'perf:browser'];
  it('an Apple-Silicon Mac with Xcode skips nothing; the Linux VPS skips the snapshots, the budgets and the selectors', () => {
    const mac = { platform: 'darwin', arch: 'arm64', ci: false, iosSdk: '/sdk', cargo: '/c/cargo' };
    expect(skippedOn(mac, STEPS)).toEqual([]);
    expect(skippedOn({ platform: 'linux', arch: 'x64', ci: false, iosSdk: null, cargo: '/c/cargo' }, STEPS)).toEqual([
      'visual: the snapshots, recorded on macOS',
      'test:perf: the budgets, an Apple-Silicon Mac’s',
      'perf:browser: the budgets, an Apple-Silicon Mac’s',
      'test: the shell’s Objective-C selectors, read in the iOS SDK',
      'test:rust: the shell’s Rust tests, Apple’s code',
    ]);
    expect(skippedOn({ ...mac, arch: 'x64', iosSdk: null }, ['e2e', 'test:perf'])).toEqual([
      'test:perf: the budgets, an Apple-Silicon Mac’s',
    ]); // only the steps the run ran: an Intel Mac, a docs plan's steps
    expect(skippedOn({ ...mac, cargo: null }, STEPS)).toEqual([
      'test:rust: the shell’s Rust tests, cargo not installed',
    ]);
    expect([measuresBudgets(mac), comparesSnapshots(mac), comparesSnapshots({ ...mac, ci: true })]).toEqual([
      true,
      true,
      false,
    ]);
  });
});
