// [DATA-58] ADR 200 decision 26: every way a completion is asked for, recorded, written or read, listed by file, so a new
// one is seen and checked against the one writer of completions (D131; the advance of unit 7 reaches every one of them).
import { describe, expect, it } from 'vitest';
import { PRODUCT } from '../../scripts/arch/scopes';
import { isTestCode, readSources, REPO_ROOT } from '../../scripts/lib/paths';

/** The code without its comments, so a doc naming a function isn't a call of it. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

const PRODUCT_CODE = readSources(REPO_ROOT, PRODUCT)
  .filter((f) => !isTestCode(f.path))
  .map((f) => ({ path: f.path, code: withoutComments(f.content) }));

/** Each form, and the files that may hold it: a call, a record, the writer's wiring, a read of the step's outcome. */
const FORMS: Record<string, { pattern: RegExp; files: string[] }> = {
  'a status set (completing or reopening)': {
    pattern: /\bsetStatusesTx\(/,
    files: ['packages/core/src/into-view.ts', 'packages/core/src/operations/tasks.ts', 'packages/core/src/tasks.ts'],
  },
  'one task completed or reopened': {
    pattern: /\b(completeTaskTx|reopenTaskTx)\(/,
    files: ['packages/core/src/into-view.ts', 'packages/core/src/seed/build.ts'],
  },
  'a completion recorded': { pattern: /\btx\.complete\(/, files: ['packages/core/src/tasks.ts'] },
  'the recorded completions read': { pattern: /(?<!\.\.)\.completing\b/, files: ['packages/core/src/completions.ts', 'packages/core/src/tx.ts'] },
  'the writer of completions, wired or run': { pattern: /\bwriteCompletions(Tx)?\b/, files: ['packages/core/src/completions.ts', 'packages/core/src/tx.ts', 'packages/core/src/wiring.ts'] },
  'the step’s completions read': { pattern: /\.completions\b/, files: ['packages/core/src/commands/tasks.ts'] },
  'a done status written by hand': { pattern: /\bstatus: 'done'/, files: ['packages/core/src/completions.ts'] },
};

describe('the paths of a completion (ADR 200 decision 26)', () => {
  it.each(Object.entries(FORMS))('[DATA-58] %s: only where listed', (_, { pattern, files }) => {
    const found = PRODUCT_CODE.filter((f) => pattern.test(f.code)).map((f) => f.path).sort();
    expect(found).toEqual([...files].sort());
  });

  it('[DATA-58] the forms see a call, not a word in a comment about it', () => {
    expect(FORMS['a completion recorded']!.pattern.test('    if (status === \'done\') tx.complete(String(row.id));')).toBe(true);
    expect(FORMS['the step’s completions read']!.pattern.test('const asked = set.completions.filter((c) => selected.has(c.id));')).toBe(true);
    expect(withoutComments('/**\n * written by `writeCompletionsTx`, a reopening\n */\n  run(); // writeCompletions(tx)')).not.toMatch(FORMS['the writer of completions, wired or run']!.pattern);
    expect(FORMS['the recorded completions read']!.pattern.test('{ tasks: [...completing], openSubtasks: below }')).toBe(false);
    expect(withoutComments("const url = 'https://example.com'; // note")).toBe("const url = 'https://example.com'; ");
  });
});
