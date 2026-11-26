// Evolu opened by a test: one opener, so every test's database is in memory under the shared worker's folder unless the
// test says otherwise, and closed when its file ends (`tests/setup/close-evolu.ts` reads the global it registers on).
import { tmpdir } from 'node:os';
import { openEvoluNode, type OpenEvoluNodeOptions } from './evolu/node';
import type { OpenedEvolu } from './evolu/open';

/**
 * How each Evolu database a test file opened is closed, on the global (`Symbol.for('cinnabar.openedOnEvolu')`), so the
 * setup file closes them when the file ends without loading Evolu into every test file.
 */
const openedOnEvolu = ((globalThis as Record<symbol, unknown>)[Symbol.for('cinnabar.openedOnEvolu')] ??=
  []) as (() => Promise<void>)[];

/**
 * Opens Evolu in Node for a test: in memory, in the temporary folder (the shared worker's, which a later instance on a
 * file must share or be `isolated`), unless `o` says otherwise. Closed when the file ends; `dispose` closes it sooner
 * (a test that needs it gone before its relay stops), and closing it twice is closing it once.
 */
export async function openTestEvolu(appName: string, o: Partial<OpenEvoluNodeOptions> = {}): Promise<OpenedEvolu> {
  const opened = await openEvoluNode({ appName, dir: tmpdir(), memoryOnly: true, ...o });
  let closed: Promise<void> | null = null;
  const dispose = () => (closed ??= opened.dispose());
  openedOnEvolu.push(dispose);
  return { ...opened, dispose };
}
