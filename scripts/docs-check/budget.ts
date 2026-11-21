// docs:check's size budget (ADR 134 decisions 1 and 9): what every session reads at its start stays small. The reading set
// holds the rules that apply to every change, under one total; what is looked up when needed (the owner map, the runbooks)
// is reference, outside it, and has no budget, only links from the reading set. Pure: the entry point reads the files.

/** What CLAUDE.md says every session reads at its start, and what it says to open when needed. */
export interface NamedDocs {
  /** The reading set: CLAUDE.md ("this file") and the documents named before "Reference,". */
  files: string[];
  /** The reference documents: named from "Reference," to "Known work". */
  references: string[];
}

const PARAGRAPH = /^\*\*Read at the start of every session\*\*(.*)$/m;

/** The reading set and the reference documents, read from CLAUDE.md's "Read at the start of every session" paragraph, the catalogue they are (R-258). */
export function namedDocs(claudeMd: string): NamedDocs {
  const paragraph = PARAGRAPH.exec(claudeMd)?.[1];
  const parts = paragraph && /^(.*?)\bReference,(.*?)\bKnown work\b/.exec(paragraph);
  if (!parts)
    throw new Error(
      'CLAUDE.md has no "**Read at the start of every session**" paragraph naming its reference documents after "Reference," and before "Known work" (ADR 134)',
    );
  const docs = (text: string) => [...text.matchAll(/`(docs\/[\w./-]+\.md)`/g)].map((m) => m[1] as string);
  return { files: ['CLAUDE.md', ...docs(parts[1] ?? '')], references: docs(parts[2] ?? '') };
}

/** The reading set's budget, in KB (1024 bytes), all files together (ADR 134 decision 9: the owner, 2026-10-23). */
export const READING_SET_KB = 44;

/** A file's own cap inside the total: the handoff, the one file a session appends to rather than rewrites. */
export const FILE_CAPS_KB: Readonly<Record<string, number>> = { 'docs/progress.md': 6 };

/** What is wrong with the reading set's sizes, given each file's size in bytes (`null`: the file is missing). */
export function budgetProblems(
  sizeOf: (path: string) => number | null,
  o: { files: readonly string[]; totalKb: number; capsKb: Readonly<Record<string, number>> },
): string[] {
  const missing = o.files
    .filter((p) => sizeOf(p) === null)
    .map((p) => `${p} is missing: it is in the reading set (ADR 134)`);
  const total = o.files.reduce((sum, p) => sum + (sizeOf(p) ?? 0), 0);
  const over =
    total > o.totalKb * 1024
      ? [
          `the reading set is ${(total / 1024).toFixed(1)} KB, over its budget of ${o.totalKb} KB (ADR 134): move what is looked up rather than read every session to a reference document, or a rule that a check could hold to a check`,
        ]
      : [];
  const capped = Object.entries(o.capsKb).flatMap(([p, kb]) => {
    const size = sizeOf(p);
    return size !== null && size > kb * 1024
      ? [
          `${p} is ${(size / 1024).toFixed(1)} KB, over its cap of ${kb} KB (ADR 134): rewrite it, and move history to docs/archive/`,
        ]
      : [];
  });
  return [...missing, ...over, ...capped];
}

/** Each reference document no file of the reading set names: nothing would lead a session to it (ADR 134 decision 9). */
export function referenceProblems(textOf: (path: string) => string, o: NamedDocs): string[] {
  return o.references
    .filter((r) => !o.files.some((p) => textOf(p).includes(`\`${r}\``)))
    .map((r) => `${r} is named by no file of the reading set: say there when to open it (ADR 134)`);
}

/** The documents docs:check holds whole to the repo's paths (ADR 134): the reading set, the reference documents, the backlog and
 * the reviewer's checklist; `docs/architecture.md` is checked first (`checkedText`), and the owner map's rows by `owners.ts`. */
export const wholeDocs = (named: NamedDocs): string[] => [
  ...named.files.filter((p) => p !== 'docs/architecture.md'),
  ...named.references,
  'docs/backlog.md',
  'docs/reviews/commit-review.md',
];
