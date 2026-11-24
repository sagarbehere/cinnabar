import { describe, expect, it } from 'vitest';
import type { OutlineItem } from '../../packages/core/src';
import { draggedSubtree } from '../../packages/ui/src/logic/drag';
import { followRows } from '../../packages/ui/src/logic/list-cursor';
import type { ListRow } from '../../packages/ui/src/logic/rows';

// The iPhone check's P1: work over the list that scanned the list again for each row or each selected task took seconds
// at 10,000 (a sheet's Add, 6–8 s). Each case here is many times slower that way than with sets (each says by how much).
// Run alone (`npm run test:perf`, ADR 051), with room for a slower machine.
const ids = Array.from({ length: 10_000 }, (_, i) => `t${i}`);
const timed = <T>(work: () => T): [T, number] => {
  const started = performance.now();
  return [work(), performance.now() - started];
};

describe('list work at 10,000 rows, everything selected', () => {
  it('[UI-48] [UI-36] the selection follows half of them leaving the list', () => {
    const [follow, ms] = timed(() =>
      followRows(
        ids,
        ids.filter((_, i) => i % 2),
        ids,
        ids[0] ?? null,
      ),
    );
    expect(ms).toBeLessThan(250); // a scan of the list per selected task: about 1.2 s on the Mac; sets: a few ms
    expect(follow?.selection).toHaveLength(5_000);
  });

  it('[UI-18] [UI-36] a drag of them all finds what it drags', () => {
    const rows: ListRow[] = ids.map((id) => ({
      kind: 'task',
      key: id,
      id,
      fold: id,
      depth: 0,
      item: { id, depth: 0, dimmed: false } as OutlineItem,
      hasChildren: false,
      expanded: true,
    }));
    const [dragged, ms] = timed(() => draggedSubtree(rows, ids));
    expect(ms).toBeLessThan(25); // a scan of the dragged per row: about 60 ms on the Mac; a set: about 1 ms
    expect(dragged.size).toBe(10_000);
  });
});
