import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeTraceDirectories, TRACE_DIRECTORIES } from './web';

/** A private file system whose root removes what it is asked to, failing with `fail` for the names it holds. */
function rootWith(fail: Record<string, unknown>) {
  const removed: string[] = [];
  const root = {
    removeEntry: async (name: string, o: { recursive: boolean }) => {
      if (name in fail) throw fail[name];
      removed.push(`${name}${o.recursive ? ' (whole)' : ''}`);
    },
  };
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } });
  return removed;
}

afterEach(() => vi.unstubAllGlobals());

describe('the test workers’ folders (ADR 232 decision 6)', () => {
  it('[UI-113] deletes each folder whole; one already gone is fine', async () => {
    const removed = rootWith({ [TRACE_DIRECTORIES[0]]: new DOMException('gone', 'NotFoundError') });
    await removeTraceDirectories();
    expect(removed).toEqual([`${TRACE_DIRECTORIES[1]} (whole)`]);
  });

  it('[UI-113] any other failure is the caller’s to report', async () => {
    rootWith({ [TRACE_DIRECTORIES[1]]: new DOMException('busy', 'NoModificationAllowedError') });
    await expect(removeTraceDirectories()).rejects.toThrow('busy');
  });
});
