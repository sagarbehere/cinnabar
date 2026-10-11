// Tags as a set: what a tag may contain, and renaming, merging and deleting a tag on every task
// that has it (ADR 038). Adding and removing a tag on one task is in tasks.ts.
import { isAll, isAny, isCondition, isNot, type Filter, normalizeTag, tagProblem } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { addTagTx, normalizeTagOrThrow, taskTagId } from './tasks';
import type { Tx } from './tx';
import { loadViews, type View } from './views';

/** [CMD-34] The tags typed in the picker: a space or a comma separates them; a leading `#` is dropped. */
export function splitTags(text: string): string[] {
  return text.split(/[\s,]+/).map(normalizeTag).filter((w) => w !== '');
}

/** [CMD-34] The existing tags that contain a word: spelt exactly so, then starting with it, then the rest (ADR 038). */
export function rankTags(word: string, tags: readonly string[]): string[] {
  const rank = (t: string) => (t === word ? 0 : t.startsWith(word) ? 1 : 2);
  return tags.filter((t) => t.includes(word)).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** [CMD-34] What several typed words add: each one's best existing tag, else the word itself; the first word that can't be a tag stops it. */
export function tagsToAdd(words: readonly string[], tags: readonly string[]): { tags: string[] } | { problem: string } {
  const adding: string[] = [];
  for (const w of words) {
    const t = rankTags(w, tags)[0];
    const problem = tagProblem(w);
    if (t === undefined && problem) return { problem };
    const chosen = t ?? w;
    if (!adding.includes(chosen)) adding.push(chosen);
  }
  return { tags: adding };
}

/** [CMD-34] What a typed tag query offers (ADR 038); the first of `tags` is what Enter takes. */
export type TagChoices =
  /** Existing tags in order, and the word to create when no tag is spelt so. */
  | { kind: 'tags'; tags: string[]; create?: string }
  /** Several words: each completed to an existing tag, added together. */
  | { kind: 'add'; tags: string[] }
  /** A word that can't be a tag ([DATA-38]). */
  | { kind: 'invalid'; problem: string };

/** [CMD-34] The tag picker's and completion's choices for what's typed: words split by spaces and commas, a leading `#` dropped. */
export function tagChoices(query: string, tags: readonly string[]): TagChoices {
  const words = splitTags(query);
  const [word] = words;
  if (word === undefined) return { kind: 'tags', tags: [...tags].sort() };
  if (words.length > 1) {
    const add = tagsToAdd(words, tags);
    return 'problem' in add ? { kind: 'invalid', problem: add.problem } : { kind: 'add', tags: add.tags };
  }
  const ranked = rankTags(word, tags);
  if (ranked[0] === word) return { kind: 'tags', tags: ranked };
  const problem = tagProblem(word);
  return problem ? { kind: 'invalid', problem } : { kind: 'tags', tags: ranked, create: word };
}

/** [UI-65] One tag in Settings → Tags: the tasks outside the Trash that have it, and how many are done. */
export interface TagUsage {
  tag: string;
  tasks: number;
  done: number;
}

/** [UI-65] Every tag some task outside the Trash has, alphabetically, with its counts. */
export async function tagUsage(ctx: CoreContext): Promise<TagUsage[]> {
  const rows = await ctx.storage.query<{ tag: string; tasks: number; done: number }>({
    sql: `SELECT tt.tag AS tag, count(*) AS tasks, sum(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done
          FROM task_tag tt JOIN task t ON t.id = tt.task_id
          WHERE tt.isDeleted IS NOT 1 AND t.isDeleted IS NOT 1
          GROUP BY tt.tag ORDER BY tt.tag`,
    params: [],
  });
  return rows.map((r) => ({ tag: r.tag, tasks: Number(r.tasks), done: Number(r.done ?? 0) }));
}

function filterMentions(f: Filter, tag: string): boolean {
  if (isAll(f)) return f.all.some((x) => filterMentions(x, tag));
  if (isAny(f)) return f.any.some((x) => filterMentions(x, tag));
  if (isNot(f)) return filterMentions(f.not, tag);
  if (!isCondition(f) || f.field !== 'tags') return false;
  return Array.isArray(f.value) ? f.value.includes(tag) : f.value === tag;
}

/** [UI-65] The views whose filter or drop rules mention a tag. */
export async function viewsMentioningTag(ctx: CoreContext, tag: string): Promise<View[]> {
  return (await loadViews(ctx)).filter(
    (v) => filterMentions(v.filter, tag) || v.drop_rules.some((r) => r.field === 'tags' && r.value === tag),
  );
}

/** The tasks (in the Trash too, but not deleted forever) that have a tag. */
async function tasksWithTag(ctx: CoreContext, tag: string): Promise<string[]> {
  const rows = await ctx.storage.query<{ task_id: string }>({
    sql: `SELECT tt.task_id AS task_id FROM task_tag tt JOIN task t ON t.id = tt.task_id
          WHERE tt.tag = ? AND tt.isDeleted IS NOT 1 AND t.purged_at IS NULL`,
    params: [tag],
  });
  return rows.map((r) => r.task_id);
}

/**
 * [UI-65] Renames a tag on every task that has it, those in the Trash included. Renaming into an
 * existing tag merges them: each task ends up with that tag once. Views are left alone.
 */
export async function renameTagTx(tx: Tx, ctx: CoreContext, from: string, to: string): Promise<void> {
  const next = normalizeTagOrThrow(to);
  if (next === from) return;
  for (const id of await tasksWithTag(ctx, from)) {
    await addTagTx(tx, ctx, id, next); // [DATA-38] checked there
    await tx.upsert('task_tag', taskTagId(ctx, id, from), { task_id: id, tag: from, isDeleted: 1 });
  }
}

/** [UI-65] Removes a tag from every task that has it, those in the Trash included. */
export async function deleteTagTx(tx: Tx, ctx: CoreContext, tag: string): Promise<void> {
  for (const id of await tasksWithTag(ctx, tag)) {
    await tx.upsert('task_tag', taskTagId(ctx, id, tag), { task_id: id, tag, isDeleted: 1 });
    await tx.update('task', id, { updated_by: ctx.device });
  }
}
