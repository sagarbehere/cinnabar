// A test's temporary folder (ADR 163 decision 2), made by `tempDir` and removed with the test or its file.
import { afterAll, onTestFinished } from 'vitest';
import { tempDir } from '../../scripts/lib/temp-dir';

/** A folder removed when the current test ends; call it in the test or in its `beforeEach`. */
export function testDir(name: string): string {
  const dir = tempDir(name);
  onTestFinished(() => dir[Symbol.dispose]());
  return dir.path;
}

/** A folder removed when the test file ends; call it where the file's tests are declared. */
export function fileDir(name: string): string {
  const dir = tempDir(name);
  afterAll(() => dir[Symbol.dispose]());
  return dir.path;
}
