// ADR 205's amendment: what this machine can't run of the full run. Off an Apple-Silicon Mac the budgets are measured
// but not enforced; off macOS the snapshots aren't compared; without Xcode's iOS SDK the shell's Objective-C
// selectors aren't checked; off macOS or without cargo the shell's Rust tests don't run (`rust-tests.ts`). The steps and tests that skip ask these, and the full run's record names what was skipped,
// so a deploy counts only a run that skipped nothing.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { arch, platform } from 'node:os';
import { hostTarget } from './agent-package';
import { findCargo } from './format-rust';
import { BUDGET_STEPS } from '../test-impact/analysis';

/** What decides what a machine can run. */
export interface Machine {
  platform: string;
  arch: string;
  /** Xcode's iOS SDK, its path; null without Xcode. */
  iosSdk: string | null;
  /** Cargo, found as `findCargo` finds it; null where Rust isn't installed. */
  cargo: string | null;
}

/** The budgets are an M-series Mac's (`docs/spec/ui.md`, ADR 178): measured elsewhere, never enforced. */
export const measuresBudgets = (m: Pick<Machine, 'platform' | 'arch'>): boolean =>
  m.platform === 'darwin' && m.arch === 'arm64';

/** The snapshots' baselines are recorded on macOS. */
export const comparesSnapshots = (m: Pick<Machine, 'platform'>): boolean => m.platform === 'darwin';

/** Each full-run step in `steps` that skips some of its tests on `m`, with what it skips. */
export function skippedOn(m: Machine, steps: readonly string[]): string[] {
  const skipped: (readonly [step: string, what: string])[] = [
    ...(comparesSnapshots(m) ? [] : [['visual', 'the snapshots, recorded on macOS'] as const]),
    ...(measuresBudgets(m) ? [] : BUDGET_STEPS.map((step) => [step, 'the budgets, an Apple-Silicon Mac’s'] as const)),
    ...(m.iosSdk ? [] : [['test', 'the shell’s Objective-C selectors, read in the iOS SDK'] as const]),
    ...(hostTarget(m.platform, m.arch) === null
      ? [['test', 'the agent’s download, made for no system like this one'] as const]
      : []),
    ...(m.platform !== 'darwin'
      ? [['test:rust', 'the shell’s Rust tests, Apple’s code'] as const]
      : m.cargo === null
        ? [['test:rust', 'the shell’s Rust tests, cargo not installed'] as const]
        : []),
  ];
  return skipped.filter(([step]) => steps.includes(step)).map(([step, what]) => `${step}: ${what}`);
}

/** Xcode's iOS SDK's path, or null without Xcode (the Linux VPS). */
export function iosSdkPath(): string | null {
  try {
    return execFileSync('xcrun', ['--sdk', 'iphoneos', '--show-sdk-path'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null; // arch-exception(catch-to-fallback): xcrun's failure is the answer: no SDK on this machine
  }
}

/** This machine. */
export const thisMachine = (): Machine => ({
  platform: platform(),
  arch: arch(),
  iosSdk: iosSdkPath(),
  cargo: findCargo(process.env, existsSync),
});
