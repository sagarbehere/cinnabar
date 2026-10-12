// ADR 092: test processes from either checkout that were already running when the full run started.
// A leftover Vitest worker once slowed every test of a run by half without a word in its report
// (guidance log, 2026-10-12); the full run now names any such process. It never stops one.

export interface StrayProcess {
  pid: number;
  kind: 'Vitest' | 'Playwright';
  checkout: string;
  /** How long it had been running when the full run started, in seconds. */
  runningFor: number;
}

/** Seconds from `ps`'s elapsed time, `[[dd-]hh:]mm:ss`. */
export function parseElapsed(text: string): number {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text.trim());
  if (!m) throw new Error(`Unreadable elapsed time from ps: “${text}”`);
  const [days, hours, minutes, seconds] = [m[1], m[2], m[3], m[4]].map((x) => Number(x ?? 0)) as [number, number, number, number];
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
}

/** The kind of test process a command line is, for a checkout, or null. */
function testProcess(command: string, checkout: string): StrayProcess['kind'] | null {
  if (command.includes(`${checkout}/node_modules/vitest/`)) return 'Vitest';
  if (command.includes(`${checkout}/node_modules/playwright/`) || command.includes(`${checkout}/node_modules/@playwright/`)) return 'Playwright';
  return null;
}

/**
 * The test processes in `ps -axo pid=,etime=,command=` output, taken `takenAt` (ms) and older than
 * `startedAt` (ms), whose command line runs a checkout's own Vitest or Playwright. A line `ps` gives
 * that isn't `pid elapsed command` stops the run: it means the format changed, not that there are none.
 */
export function strayTestProcesses(ps: string, o: { checkouts: readonly string[]; startedAt: number; takenAt: number }): StrayProcess[] {
  const strays: StrayProcess[] = [];
  for (const line of ps.split('\n').filter((l) => l.trim() !== '')) {
    const m = /^\s*(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (!m) throw new Error(`Unreadable line from ps: “${line}”`);
    const [pid, elapsed, command] = [Number(m[1]), parseElapsed(m[2] as string), m[3] as string];
    const runningFor = elapsed - Math.round((o.takenAt - o.startedAt) / 1000);
    if (runningFor <= 0) continue; // started with or after the run
    for (const checkout of o.checkouts) {
      const kind = testProcess(command, checkout);
      if (kind) strays.push({ pid, kind, checkout, runningFor });
    }
  }
  return strays;
}

const duration = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min` : `${s} s`);

/** What the full run says about them, or null when there are none. */
export function strayNote(strays: readonly StrayProcess[]): string | null {
  if (strays.length === 0) return null;
  const list = strays.map((s) => `${s.kind} pid ${s.pid} in ${s.checkout}, running ${duration(s.runningFor)}`).join('; ');
  const n = strays.length === 1 ? '1 test process was' : `${strays.length} test processes were`;
  return `${n} already running when this run started, and may have slowed it: ${list}. Not stopped (ADR 092).`;
}
