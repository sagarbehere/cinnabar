// tasks_v: the query-time projection filters compile against ([DATA-14]–[DATA-16], [TREE-08]).
// It's plain SQL (common table expressions), so every adapter can run it.

import type { PropertyColumn } from './adapter';

export type { PropertyColumn };

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;
const literal = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Longest parent chain the tree walk follows; deeper chains are treated like cycles. */
export const MAX_DEPTH = 256;

/**
 * The CTEs that define `tasks_v`, for use after `WITH RECURSIVE`. Columns: every `task` column
 * with spec names (`created_at`, `updated_at`), `tags` (JSON array), one column per property
 * (plus `<key>__rank` for selects), and `depth`, `root_id`, `ancestor_ids` (JSON, nearest first),
 * `child_count`, `open_child_count`, `is_leaf`.
 *
 * Tasks whose parent chain loops (a cycle created by concurrent moves on two devices) are still
 * listed, with NULL `depth`, `root_id` and `ancestor_ids`, so the cycle repair can find them.
 */
export function tasksViewCtes(properties: readonly PropertyColumn[]): string {
  const propJoins = properties.map(
    (p, i) => `LEFT JOIN task_prop p${i} ON p${i}.task_id = t.id AND p${i}.property_id = ${literal(p.id)} AND p${i}.isDeleted IS NOT 1`,
  );
  const propColumns = properties.flatMap((p, i) => {
    const value = p.type === 'multi_select' ? `p${i}.value` : `json_extract(p${i}.value, '$')`;
    const cols = [`${value} AS ${ident(p.key)}`];
    if (p.type === 'select') {
      const cases = (p.options ?? []).map((o, rank) => `WHEN ${literal(o.id)} THEN ${rank}`).join(' ');
      cols.push(`CASE json_extract(p${i}.value, '$') ${cases} ELSE NULL END AS ${ident(`${p.key}__rank`)}`);
    }
    return cols;
  });

  return `
tree(id, root_id, depth, path, ancestor_ids) AS (
  SELECT r.id, r.id, 0, '/' || r.id || '/', '[]'
    FROM task r
    WHERE r.isDeleted IS NOT 1
      AND (r.parent_id IS NULL OR NOT EXISTS (SELECT 1 FROM task q WHERE q.id = r.parent_id AND q.isDeleted IS NOT 1))
  UNION ALL
  SELECT c.id, p.root_id, p.depth + 1, p.path || c.id || '/',
         CASE WHEN p.ancestor_ids = '[]' THEN json_array(p.id) ELSE '[' || json_quote(p.id) || ',' || substr(p.ancestor_ids, 2) END
    FROM tree p JOIN task c ON c.parent_id = p.id
    WHERE c.isDeleted IS NOT 1 AND instr(p.path, '/' || c.id || '/') = 0 AND p.depth < ${MAX_DEPTH}
),
tasks_v AS (
  SELECT t.id, t.parent_id, t.order_key, t.title, t.notes, t.status, t.completed_at, t.do_date, t.do_time,
         t.due_date, t.deadline, t.recurrence, t.created_by, t.updated_by, coalesce(t.inbox, 0) AS inbox,
         t.createdAt AS created_at, coalesce(t.updatedAt, t.createdAt) AS updated_at,
         (SELECT coalesce(json_group_array(tag), '[]') FROM (SELECT tag FROM task_tag
            WHERE task_id = t.id AND isDeleted IS NOT 1 ORDER BY tag)) AS tags,
         tr.depth, tr.root_id, tr.ancestor_ids,
         (SELECT count(*) FROM task c WHERE c.parent_id = t.id AND c.isDeleted IS NOT 1) AS child_count,
         (SELECT count(*) FROM task c WHERE c.parent_id = t.id AND c.isDeleted IS NOT 1 AND c.status = 'open') AS open_child_count,
         NOT EXISTS (SELECT 1 FROM task c WHERE c.parent_id = t.id AND c.isDeleted IS NOT 1) AS is_leaf${propColumns.length ? `,\n         ${propColumns.join(',\n         ')}` : ''}
    FROM task t
    LEFT JOIN tree tr ON tr.id = t.id
    ${propJoins.join('\n    ')}
    WHERE t.isDeleted IS NOT 1
)`;
}

/** Columns of tasks_v that hold JSON arrays. */
export const tasksViewJsonColumns = (properties: readonly PropertyColumn[]) => [
  'tags',
  'ancestor_ids',
  ...properties.filter((p) => p.type === 'multi_select').map((p) => p.key),
];
