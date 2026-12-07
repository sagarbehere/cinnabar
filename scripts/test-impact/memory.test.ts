import { describe, expect, it } from 'vitest';
import {
  freeFromMeminfo,
  freeFromMemoryPressure,
  largestProcesses,
  memoryLine,
  mustStop,
  START_MIN_FREE_PERCENT,
  startProblem,
  STOP_MIN_FREE_PERCENT,
} from './memory';

const PS = `  9000 101 /Applications/Firefox.app/Contents/MacOS/firefox
 3145728 202 /Users/p/Library/Caches/ms-playwright/webkit-2200/pw_run.sh
   512 303 claude
 not a process line
 2097152 404 node`;

describe('ADR 252: the full run’s watch on free memory', () => {
  it('reads macOS’s free percentage, and Linux’s available memory over the total', () => {
    expect(
      freeFromMemoryPressure(
        'The system has 51539607552 (3145728 pages with a page size of 16384).\nSystem-wide memory free percentage: 92%\n',
      ),
    ).toBe(92);
    expect(freeFromMemoryPressure('nothing to read')).toBeNull();
    expect(freeFromMeminfo('MemTotal:       16000000 kB\nMemFree:  100 kB\nMemAvailable:    4000000 kB\n')).toBe(25);
    expect(freeFromMeminfo('MemTotal:       16000000 kB\n')).toBeNull();
  });

  it('names the largest processes by resident memory, largest first, skipping lines it can’t read', () => {
    expect(largestProcesses(PS, 3)).toEqual([
      { pid: 202, mb: 3072, command: '/Users/p/Library/Caches/ms-playwright/webkit-2200/pw_run.sh' },
      { pid: 404, mb: 2048, command: 'node' },
      { pid: 101, mb: 9, command: '/Applications/Firefox.app/Contents/MacOS/firefox' },
    ]);
  });

  it('records a sample as one line: the time, the free percentage, each process by name and size', () => {
    expect(memoryLine(new Date('2026-12-07T09:00:00.000Z'), 41, largestProcesses(PS, 2))).toBe(
      '2026-12-07T09:00:00.000Z free 41%: pw_run.sh 3072 MB, node 2048 MB',
    );
  });

  it('refuses to start below its floor, naming what holds the memory, and stops below the lower line', () => {
    expect(startProblem(START_MIN_FREE_PERCENT, [])).toBeNull();
    expect(startProblem(START_MIN_FREE_PERCENT - 1, largestProcesses(PS, 1))).toBe(
      `only ${START_MIN_FREE_PERCENT - 1}% of memory is free (the full run starts at ${START_MIN_FREE_PERCENT}% or more, ADR 252); the largest: pw_run.sh 3072 MB`,
    );
    expect([mustStop(STOP_MIN_FREE_PERCENT), mustStop(STOP_MIN_FREE_PERCENT - 1)]).toEqual([false, true]);
  });
});
