import { describe, expect, it } from 'vitest';
import { parseDiff } from './gather';

describe('reading git diff -U0 (ADR 042)', () => {
  it('files, statuses and hunks with their old and new lines', () => {
    const diff = [
      'diff --git a/apps/app/src/store.ts b/apps/app/src/store.ts', 'index 1..2 100644', '--- a/apps/app/src/store.ts', '+++ b/apps/app/src/store.ts',
      '@@ -15 +15 @@ x', '-  old();', '+  new();', '@@ -30,0 +31,2 @@', '+  a();', '+  b();',
      'diff --git a/x.ts b/x.ts', 'new file mode 100644', '--- /dev/null', '+++ b/x.ts', '@@ -0,0 +1 @@', '+x',
      'diff --git a/old.ts b/new.ts', 'similarity index 90%', 'rename from old.ts', 'rename to new.ts',
      'diff --git a/gone.ts b/gone.ts', 'deleted file mode 100644', '--- a/gone.ts', '+++ /dev/null', '@@ -1 +0,0 @@', '-y',
    ].join('\n');
    const c = parseDiff(diff);
    expect(c.map((x) => [x.path, x.status, x.oldPath])).toEqual([
      ['apps/app/src/store.ts', 'modified', undefined], ['x.ts', 'added', undefined], ['new.ts', 'renamed', 'old.ts'], ['gone.ts', 'deleted', 'gone.ts'],
    ]);
    expect(c[0]?.hunks).toEqual([
      { oldStart: 15, oldCount: 1, newStart: 15, newCount: 1, removed: ['  old();'], added: ['  new();'] },
      { oldStart: 30, oldCount: 0, newStart: 31, newCount: 2, removed: [], added: ['  a();', '  b();'] },
    ]);
  });
});
