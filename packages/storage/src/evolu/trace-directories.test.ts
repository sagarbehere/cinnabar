import { describe, expect, it } from 'vitest';
import { removeTraceFolders, TRACE_DIRECTORIES } from './delete';

/** A private file system's root that removes what it is asked to, failing with `fail` for the names it holds. */
function rootWith(fail: Record<string, unknown>) {
  const removed: string[] = [];
  const root = {
    removeEntry: async (name: string, o: { recursive: boolean }) => {
      if (name in fail) throw fail[name];
      removed.push(`${name}${o.recursive ? ' (whole)' : ''}`);
    },
  } as unknown as FileSystemDirectoryHandle;
  return { removed, root: async () => root };
}

describe('the trace’s old folders (ADR 232 decision 6)', () => {
  it('[UI-113] deletes each folder whole; one already gone is fine', async () => {
    const t = rootWith({ [TRACE_DIRECTORIES[0]]: new DOMException('gone', 'NotFoundError') });
    await removeTraceFolders(t.root);
    expect(t.removed).toEqual([`${TRACE_DIRECTORIES[1]} (whole)`]);
  });

  it('[UI-113] any other failure is the caller’s to report', async () => {
    const t = rootWith({ [TRACE_DIRECTORIES[1]]: new DOMException('busy', 'NoModificationAllowedError') });
    await expect(removeTraceFolders(t.root)).rejects.toThrow('busy');
  });
});
