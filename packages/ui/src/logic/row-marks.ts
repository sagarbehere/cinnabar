// [UI-54] [UI-18] What marks a task list's rows: the rows tinted as selected, one a task (ADR 212's amendment of
// 2026-11-23, decision 16: `tintedKeys`), whether a row's neighbour is tinted too (they join into one block), and the one
// row lit as a drop's new parent (`newParentKey`).
import { computed, type ComputedRef } from 'vue';
import { newParentKey } from './drag';
import { tintedKeys } from './list-cursor';

type Row = { kind: string; id?: string; key?: string };
const NONE_CHOSEN: ReadonlyMap<string, string> = new Map();

export function rowMarks(
  rows: ComputedRef<readonly Row[]>,
  o: () => {
    selection: readonly string[];
    chosen?: ReadonlyMap<string, string> | undefined;
    activeId: string | null;
    drag?: { newParentId: string | null; line: { index: number } | null } | null | undefined;
  },
) {
  const selected = computed(() =>
    tintedKeys(
      rows.value.flatMap((r) => (r.kind === 'task' && r.key !== undefined ? [r.key] : [])),
      o().selection,
      o().chosen ?? NONE_CHOSEN,
      o().activeId,
    ),
  );
  /** Whether the drawn row `i` is tinted too. */
  const selectedAt = (i: number) => {
    const r = rows.value[i];
    return r?.kind === 'task' && r.key !== undefined && selected.value.has(r.key);
  };
  const litParent = computed(() => {
    const drag = o().drag;
    return drag?.line ? newParentKey(rows.value, drag.newParentId, drag.line.index) : null;
  });
  return { selected, selectedAt, litParent };
}
