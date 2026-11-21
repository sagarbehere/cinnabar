/**
 * JSON-lines logs (the run log, the review log): one way to append and to read them (R-92). A line that
 * doesn't parse is named on stderr with its file and line number, and skipped: one bad line never hides
 * the rest, and never passes silently.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function appendJsonLine(file: string, record: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(record)}\n`);
}

export function readJsonLines<T>(file: string, warn: (message: string) => void = (m) => console.warn(m)): T[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, i) => {
      if (!line.trim()) return [];
      try {
        return [JSON.parse(line) as T];
      } catch (e) {
        warn(`${file}:${i + 1} doesn't parse (${(e as Error).message}); skipped`);
        return [];
      }
    });
}
