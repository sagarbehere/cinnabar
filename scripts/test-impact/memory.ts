// ADR 252: the full run's watch on free memory. It refuses to start on a machine short of memory, records free memory
// and the largest processes while it runs, and stops its own steps before the machine runs out. The rules are here,
// tested; `verify-commit.ts` wires them. `arch:check` reads free memory here too, to size ESLint's threads (ADR 267).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** ADR 252 decision 1: below this free percentage the full run doesn't start. */
export const START_MIN_FREE_PERCENT = 35;
/** ADR 252 decision 3: below this free percentage the full run stops its own steps. */
export const STOP_MIN_FREE_PERCENT = 10;
/** ADR 252 decision 2: how often the full run records free memory. */
export const MEMORY_SAMPLE_MS = 30_000;
/** How many of the largest processes a record names. */
const LARGEST = 8;

/** macOS: the free percentage `memory_pressure -Q` reports ("System-wide memory free percentage: 92%"), or null. */
export function freeFromMemoryPressure(text: string): number | null {
  const m = /memory free percentage:\s*(\d+)%/i.exec(text);
  return m ? Number(m[1]) : null;
}

/** Linux: `/proc/meminfo`'s available memory as a percentage of the total, or null. */
export function freeFromMeminfo(text: string): number | null {
  const kb = (name: string) => {
    const m = new RegExp(`^${name}:\\s+(\\d+) kB`, 'm').exec(text);
    return m ? Number(m[1]) : null;
  };
  const [total, available] = [kb('MemTotal'), kb('MemAvailable')];
  return total && available !== null ? Math.round((available / total) * 100) : null;
}

/** The machine's free memory now, as a percentage, read as decision 1 reads it; throws if it can't be read. */
export function freePercentNow(): number {
  const free =
    process.platform === 'darwin'
      ? freeFromMemoryPressure(execFileSync('memory_pressure', ['-Q'], { encoding: 'utf8' }))
      : freeFromMeminfo(readFileSync('/proc/meminfo', 'utf8'));
  if (free === null) throw new Error('the free memory could not be read (ADR 252)');
  return free;
}

/** A process as a memory record names it. */
export interface ProcessMemory {
  pid: number;
  mb: number;
  command: string;
}

/** The largest processes by resident memory, from `ps -axo rss=,pid=,comm=` (resident size in KB). */
export function largestProcesses(ps: string, count = LARGEST): ProcessMemory[] {
  return ps
    .split('\n')
    .flatMap((line) => {
      const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
      return m ? [{ pid: Number(m[2]), mb: Math.round(Number(m[1]) / 1024), command: (m[3] as string).trim() }] : [];
    })
    .sort((a, b) => b.mb - a.mb)
    .slice(0, count);
}

/** A process's name as a record shows it: the last part of its path. */
const shortName = (command: string) => command.split('/').at(-1) ?? command;

/** ADR 252 decision 2: one line of the memory record. */
export const memoryLine = (at: Date, free: number, largest: readonly ProcessMemory[]): string =>
  `${at.toISOString()} free ${free}%: ${largest.map((p) => `${shortName(p.command)} ${p.mb} MB`).join(', ')}`;

/** ADR 252 decision 1: why the full run doesn't start, or null. */
export const startProblem = (free: number, largest: readonly ProcessMemory[]): string | null =>
  free < START_MIN_FREE_PERCENT
    ? `only ${free}% of memory is free (the full run starts at ${START_MIN_FREE_PERCENT}% or more, ADR 252); the largest: ${largest
        .slice(0, 5)
        .map((p) => `${shortName(p.command)} ${p.mb} MB`)
        .join(', ')}`
    : null;

/** ADR 252 decision 3: whether the full run stops its own steps now. */
export const mustStop = (free: number): boolean => free < STOP_MIN_FREE_PERCENT;
