// Run records and test results as the run log stores them, for this folder's tests: one place to build them.
import type { RunRecord, TestResult } from './runlog';

/** A test's result: its id as its title, on Chromium unless given, taking a second. */
export const res = (id: string, status: TestResult['status'], project = 'chromium'): TestResult => ({
  id,
  title: id,
  project,
  status,
  duration: 1000,
});

/** A full run on the Mac of tree t1 (commit c1) at 10:00 on 1 Oct 2026, a minute long, with no results; `r` replaces any of it. */
export const run = (r: Partial<RunRecord>): RunRecord => ({
  at: '2026-10-01T10:00:00Z',
  machine: 'mac',
  tier: 'full',
  tree: 't1',
  commit: 'c1',
  seconds: 60,
  results: [],
  failedSteps: [],
  ...r,
});
