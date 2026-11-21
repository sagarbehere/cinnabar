// [DROP-08] The view editor's check of a view's add and drop rules: what a new task added there
// gets, whether the rules work for a blank task and a sample of tasks, and whether that blocks Save.
import { hasRawSql, type Change } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { blankTaskRow, dropPreview, newTaskRules, type TitledRow } from './drop-rules';
import { taskIs } from './lifecycle';
import { queryTasks, type DecodedTask, type Schema } from './query';
import { statusIs } from './status';
import { branchesOf } from './view-branch';
import type { View } from './views';
import { quotedTitle } from './title-text';

/** [DROP-08] How many tasks the editor checks a view's rules against. */
const RULE_SAMPLES = 20;

/** [DROP-08] The tasks the editor checks a view's rules against: up to `RULE_SAMPLES` open tasks (the lowest ids). */
export async function dropRuleSamples(ctx: CoreContext, schema: Schema): Promise<DecodedTask[]> {
  const ids = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task WHERE ${taskIs('live')} AND ${statusIs('open')} ORDER BY id LIMIT ${RULE_SAMPLES}`,
    params: [],
  });
  return queryTasks(ctx, schema, { ids: ids.map((r) => r.id) });
}

/**
 * [DROP-08] The effective rules must make a blank task, and each sample task, match the filter.
 * Returns one problem per failing task (empty when the rules work).
 */
export function dropRuleProblems(
  ctx: CoreContext,
  schema: Schema,
  view: View,
  samples: readonly TitledRow[],
): string[] {
  if (hasRawSql(view.filter)) return [];
  // A branch's own task, and the tasks above it, can't move into the branch: the tree keeps them
  // out, whatever the rules say.
  const outside = new Set(branchesOf(view.filter).flatMap((id) => [id, ...(schema.invert.ancestorIdsOf(id) ?? [])]));
  const problems: string[] = [];
  for (const row of [blankTaskRow(ctx), ...samples.filter((r) => !outside.has(r.id))]) {
    const plan = dropPreview(schema, view, row);
    if (!plan.ok) {
      problems.push(`${row.title ? quotedTitle(row.title) : 'A new task'}: ${plan.reason}`);
      if (row.title === '') break; // no rules at all: one message is enough
    }
  }
  return problems;
}

/** [DROP-08] The editor's check of a view's rules, as `viewRuleCheck` works it out. */
export interface ViewRuleCheck {
  /** The inferred changes for a new task, minus the fields the view's own rules set; null: nothing can be inferred. */
  inferred: readonly Change[] | null;
  /** A new task already matches the filter. */
  alreadyMatches: boolean;
  problems: readonly string[];
  /** Rules you wrote must work, so their problems block Save; a view without rules that can't place tasks just isn't a drop target. */
  blocking: boolean;
  /** What the editor says under the rules: a problem that blocks Save, a note, or that the rules work. */
  status: { tone: 'blocking' | 'note' | 'ok'; text: string };
}

/** [DROP-08] The editor's sentence for a check: its first problem, or "nothing can be inferred", or what a new task will do. */
function checkStatus(c: Omit<ViewRuleCheck, 'status'>): ViewRuleCheck['status'] {
  if (c.blocking) return { tone: 'blocking', text: c.problems[0] as string };
  if (c.problems.length) {
    return {
      tone: 'note',
      text:
        c.inferred === null
          ? 'Tasks can’t be added or dropped here (nothing can be inferred). Add a rule to make it a drop target.'
          : (c.problems[0] as string),
    };
  }
  return {
    tone: 'ok',
    text: c.alreadyMatches
      ? 'A new task already matches this view.'
      : 'A task changed by these rules will match this view.',
  };
}

/** [DROP-08] The check of `view`'s rules against a blank task and `samples` (`dropRuleSamples`). */
export function viewRuleCheck(
  ctx: CoreContext,
  schema: Schema,
  view: View,
  samples: readonly TitledRow[],
): ViewRuleCheck {
  const { inferred, alreadyMatches } = newTaskRules(schema, view, blankTaskRow(ctx));
  const ruled = view.drop_rules.length > 0;
  // A view a new task already matches needs no rules: until you write one there is nothing to check.
  const problems = alreadyMatches && !ruled ? [] : dropRuleProblems(ctx, schema, view, samples);
  const check = { inferred, alreadyMatches, problems, blocking: ruled && problems.length > 0 };
  return { ...check, status: checkStatus(check) };
}

/**
 * [DROP-08] D99 (R-320): why a view may not be stored with these rules, or null: the editor's blocking warning, asked
 * of a write itself (`createView`, `updateView`), on the sample tasks as they are now.
 */
export async function blockingRuleProblem(ctx: CoreContext, schema: Schema, view: View): Promise<string | null> {
  if (!view.drop_rules.length) return null; // no rules written: nothing can block (Pin as view), no samples read
  const check = viewRuleCheck(ctx, schema, view, await dropRuleSamples(ctx, schema));
  return check.blocking ? (check.problems[0] ?? null) : null;
}
