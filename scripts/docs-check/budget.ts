// docs:check's size budget (ADR 134 decisions 1 and 9): what every session reads at its start stays small. The reading set
// holds the rules that apply to every change, under one total; what is looked up when needed (the owner map, the runbooks)
// is reference, outside it, and has no budget, only links from the reading set. Pure: the entry point reads the files.

/** The reading set: every session reads these at its start (CLAUDE.md). */
export const READING_SET: readonly string[] = ['CLAUDE.md', 'docs/progress.md', 'docs/architecture.md', 'docs/lessons.md', 'docs/process.md'];

/** The reading set's budget, in KB (1024 bytes), all files together (ADR 134 decision 9: the owner, 2026-10-23). */
export const READING_SET_KB = 44;

/** A file's own cap inside the total: the handoff, the one file a session appends to rather than rewrites. */
export const FILE_CAPS_KB: Readonly<Record<string, number>> = { 'docs/progress.md': 6 };

/** Reference documents: opened when needed, so outside the budget; each is named by the reading set, or nothing leads to it. */
export const REFERENCE_DOCS: readonly string[] = ['docs/owners.md', 'docs/runbooks.md'];

/** What is wrong with the reading set's sizes, given each file's size in bytes (`null`: the file is missing). */
export function budgetProblems(
  sizeOf: (path: string) => number | null,
  o: { files: readonly string[]; totalKb: number; capsKb: Readonly<Record<string, number>> } = { files: READING_SET, totalKb: READING_SET_KB, capsKb: FILE_CAPS_KB },
): string[] {
  const missing = o.files.filter((p) => sizeOf(p) === null).map((p) => `${p} is missing: it is in the reading set (ADR 134)`);
  const total = o.files.reduce((sum, p) => sum + (sizeOf(p) ?? 0), 0);
  const over = total > o.totalKb * 1024
    ? [`the reading set is ${(total / 1024).toFixed(1)} KB, over its budget of ${o.totalKb} KB (ADR 134): move what is looked up rather than read every session to a reference document, or a rule that a check could hold to a check`]
    : [];
  const capped = Object.entries(o.capsKb).flatMap(([p, kb]) => {
    const size = sizeOf(p);
    return size !== null && size > kb * 1024 ? [`${p} is ${(size / 1024).toFixed(1)} KB, over its cap of ${kb} KB (ADR 134): rewrite it, and move history to docs/archive/`] : [];
  });
  return [...missing, ...over, ...capped];
}

/** Each reference document no file of the reading set names: nothing would lead a session to it (ADR 134 decision 9). */
export function referenceProblems(textOf: (path: string) => string, o: { files: readonly string[]; references: readonly string[] } = { files: READING_SET, references: REFERENCE_DOCS }): string[] {
  return o.references.filter((r) => !o.files.some((p) => textOf(p).includes(`\`${r}\``))).map((r) => `${r} is named by no file of the reading set: say there when to open it (ADR 134)`);
}

/** The documents docs:check holds whole to the repo's paths (ADR 134): the reading set, the owner map (its entry points also by
 * `owners.ts`), the runbooks, the backlog and the reviewer's checklist; `docs/architecture.md` is checked first (`checkedText`). */
export const WHOLE_DOCS: readonly string[] = [...READING_SET.filter((p) => p !== 'docs/architecture.md'), 'docs/owners.md', 'docs/runbooks.md', 'docs/backlog.md', 'docs/reviews/commit-review.md'];
