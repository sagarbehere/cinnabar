// docs:check's size budget (ADR 134 decision 1): the reading set an agent reads at session start stays small. A file
// over its budget is split or moved to docs/archive/, never compressed (decision 7). Pure: the entry point reads the sizes.

/** The budget of each file in the reading set, in KB (1024 bytes). */
export const DOC_BUDGETS_KB: Readonly<Record<string, number>> = {
  'CLAUDE.md': 8,
  'docs/architecture.md': 29, // the owner, 2026-10-19 and 2026-10-20 (ADR 134): every row earns its keep; the size is a backstop
  'docs/lessons.md': 8,
  'docs/progress.md': 6,
  'docs/process.md': 14, // the owner, 2026-10-19 (ADR 134), as for architecture.md
};

/** What is wrong with the reading set's sizes, given each file's size in bytes (`null`: the file is missing). */
export function budgetProblems(sizeOf: (path: string) => number | null, budgets: Readonly<Record<string, number>> = DOC_BUDGETS_KB): string[] {
  return Object.entries(budgets).flatMap(([path, kb]) => {
    const size = sizeOf(path);
    if (size === null) return [`${path} is missing: it is in the reading set (ADR 134)`];
    return size > kb * 1024 ? [`${path} is ${(size / 1024).toFixed(1)} KB, over its budget of ${kb} KB (ADR 134): split it or move history to docs/archive/`] : [];
  });
}

/** The documents docs:check holds whole to the repo's paths (ADR 134): the reading set but the owner map, which is checked
 * on its own, the backlog and the reviewer's checklist. */
export const WHOLE_DOCS: readonly string[] = [...Object.keys(DOC_BUDGETS_KB).filter((p) => p !== 'docs/architecture.md'), 'docs/backlog.md', 'docs/reviews/commit-review.md'];
