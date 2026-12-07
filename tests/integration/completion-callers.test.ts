// [DATA-58] ADR 200 decision 26: every way a completion is asked for, recorded, written or read, listed by file, so a new
// one is seen and checked against the one writer of completions (D131; the advance of unit 7 reaches every one of them).
import { describe, expect, it } from 'vitest';
import { PRODUCT } from '../../scripts/arch/scopes';
import { codeOf } from '../../scripts/lib/comments';
import { isTestCode, readSources, REPO_ROOT } from '../../scripts/lib/paths';

const PRODUCT_CODE = readSources(REPO_ROOT, PRODUCT)
  .filter((f) => !isTestCode(f.path))
  .map((f) => ({ path: f.path, code: codeOf(f.path, f.content) }));

/** Each form, and the files that may hold it: a call, a record, the writer's wiring, a read of the step's outcome. */
const FORMS: Record<string, { pattern: RegExp; files: string[] }> = {
  'a status set (completing or reopening)': {
    pattern: /\bsetStatusesTx\(/,
    files: ['packages/core/src/into-view.ts', 'packages/core/src/operations/tasks.ts', 'packages/core/src/tasks.ts'],
  },
  'one task completed or reopened': {
    pattern: /\b(completeTaskTx|reopenTaskTx)\(/,
    files: ['packages/core/src/into-view.ts', 'packages/core/src/seed/build.ts'], // declared in tasks.ts as `completeTaskTx = (…)`, which this doesn't read as a call
  },
  // R-418: every completion is recorded by `setStatusesTx` (a drop's to a done copy too, D135, through `completeTaskTx`'s hint)
  'a completion recorded': { pattern: /\.complete\(/, files: ['packages/core/src/tasks.ts'] },
  'the recorded completions read': {
    pattern: /(?<!\.\.)\.completing\b/,
    files: ['packages/core/src/completions.ts', 'packages/core/src/tx.ts'],
  },
  'the writer of completions, wired or run': {
    pattern: /\bwriteCompletions(Tx)?\b/,
    files: ['packages/core/src/completions.ts', 'packages/core/src/tx.ts', 'packages/core/src/wiring.ts'],
  },
  // `completedBy`: the label's and the series toast's one split
  // the toast's words; the agent's undo list reading a stored step's change set back whole (ADR 250 decision 9); its
  // runner giving a step's completions in its answer, as the toast reads them (decision 14)
  'the step’s completions read': {
    pattern: /\.completions\b/,
    files: [
      'packages/core/src/commands/task-words.ts',
      'packages/core/src/agent/undo-list.ts',
      'packages/core/src/agent/runner.ts',
    ],
  },
  // Review F1 of 1f287bd: a task's status column written, in any form (a literal, a variable, the shorthand), by a step under
  // any name (review 5's N1). Not seen here: a new task's insert, which carries it in its fields (born done in a view that
  // completes, E-13); an import's `upsertKnown` of a file's row and undo's revert and reapply, which write a row's columns
  // as recorded, naming none.
  'the status column written': {
    pattern: /\.(update|insert|upsert|upsertKnown)\([^;]*\bstatus\b/,
    files: ['packages/core/src/completions.ts', 'packages/core/src/tasks.ts'],
  },
  // R-413: a task row built done with its completion time, for an `upsert` that names no column itself: a done copy's
  // row ([DATA-57]), which also rewrites a live copy, or a reopened one, as done.
  'a task row built done': {
    pattern: /\bstatus:\s*'done',\s*completed_at\b/,
    files: ['packages/core/src/done-copy.ts'],
  },
  // Review F3 of 1f287bd: an operation whose result names the tasks it completed (`Completed`, `ViewApplyResult`): a
  // toast worded from it would miss what the step's end did (E-01), so each caller is read when it is added. The
  // agent's `complete_task` and `move_to_view` read its choice, and the move its plan's results, worded as `task.moveTo`
  // words them, from the step's change set first ([AGENT-24]).
  'a completing operation called, its result in hand': {
    pattern: /\b(completeTasks|moveToView|applyViewToTasksTx)\(/,
    files: [
      'packages/core/src/agent/steps/task-status.ts',
      'packages/core/src/agent/steps/moves.ts',
      'packages/core/src/commands/tasks.ts',
      'packages/core/src/into-view.ts',
      'packages/core/src/operations/tasks.ts',
    ],
  },
};

describe('the paths of a completion (ADR 200 decision 26)', () => {
  it.each(Object.entries(FORMS))('[DATA-58] %s: only where listed', (_, { pattern, files }) => {
    const found = PRODUCT_CODE.filter((f) => pattern.test(f.code))
      .map((f) => f.path)
      .sort();
    expect(found).toEqual([...files].sort());
  });

  it('[DATA-58] the forms see a call, not a word in a comment about it', () => {
    expect(
      FORMS['a completion recorded']!.pattern.test("    if (status === 'done') tx.complete(String(row.id));"),
    ).toBe(true);
    expect(FORMS['a completion recorded']!.pattern.test('step.complete(id);')).toBe(true);
    expect(
      FORMS['a task row built done']!.pattern.test("    status: 'done', completed_at: sub?.completedAt ?? tx.time(),"),
    ).toBe(true);
    expect(FORMS['a task row built done']!.pattern.test("{ id, row, status: 'done', values: {} }")).toBe(false);
    const status = FORMS['the status column written']!.pattern;
    for (const write of [
      "await tx.update('task', id, { status, completed_at: null });",
      "await step.update('task', id, { status: 'done' });",
      'tx.update("task", id, { "status": "done" })',
      "await tx.upsert('task', id, { title, status: s });",
    ])
      expect(status.test(write), write).toBe(true);
    for (const fine of [
      'const { status } = row;',
      "await tx.update('task', id, { title });",
      "if (row.status === 'done') tx.touch('task', id);",
    ])
      expect(status.test(fine), fine).toBe(false);
    expect(
      FORMS['the step’s completions read']!.pattern.test(
        'const asked = set.completions.filter((c) => selected.has(c.id));',
      ),
    ).toBe(true);
    expect(
      codeOf('x.ts', '/**\n * written by `writeCompletionsTx`, a reopening\n */\n  run(); // writeCompletions(tx)'),
    ).not.toMatch(FORMS['the writer of completions, wired or run']!.pattern);
    expect(
      FORMS['the recorded completions read']!.pattern.test('{ tasks: [...completing], openSubtasks: below }'),
    ).toBe(false);
  });
});
