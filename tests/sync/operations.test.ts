// docs/architecture.md §4 rule 10 (ADR 134): every core operation is driven by a two-replica test, inside a
// `concurrently(` block of tests/sync/, or is exempt below with its reason. A new operation fails here until it is either.
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
/** This file, whose own text names every operation. */
const SELF = 'tests/sync/operations.test.ts';

/** The operations no two-replica test drives yet, each with its reason. A name leaves when a test covers it (the test below says so). */
const EXEMPT: Readonly<Record<string, string>> = {
  createTask: 'not yet covered — backlog (tests/sync makes its tasks through testing.ts helpers, never two creates at once)',
  createView: 'not yet covered — backlog (tests/sync/chips and edits make views, but not concurrently)',
  createSidebarGroup: 'not yet covered — backlog (tests/sync/change-signal makes one, but not concurrently)',
  editTaskInRow: 'not yet covered — backlog (tests/sync/edits drives it, but not concurrently)',
  setPProperty: 'not yet covered — backlog (tests/sync/settings drives it, but not concurrently)',
  importData: 'not yet covered — backlog (an import on one device while the other edits)',
  reopenTasks: 'not yet covered — backlog',
  dropTasks: 'not yet covered — backlog',
  moveAmongSiblings: 'not yet covered — backlog',
  writeInForm: 'a building block of changePropertyType (driven concurrently) and the late-value repair, not an operation a command calls alone',
  setWeekStart: 'not yet covered — backlog',
  setViewPinned: 'not yet covered — backlog',
  resetView: 'not yet covered — backlog',
  restoreBuiltinViews: 'not yet covered — backlog',
  pinTaskAsView: 'not yet covered — backlog',
};

/**
 * The text of every `concurrently(…)` call in `source`: from its opening parenthesis to the one that closes it.
 * Parentheses inside strings and comments count too; a test's edits don't write unbalanced ones.
 */
function concurrentBlocks(source: string): string[] {
  const blocks: string[] = [];
  for (const m of source.matchAll(/\bconcurrently\(/g)) {
    const start = m.index + m[0].length;
    let depth = 1;
    let k = start;
    for (; k < source.length && depth > 0; k++) {
      if (source[k] === '(') depth++;
      else if (source[k] === ')') depth--;
    }
    blocks.push(source.slice(start, k - 1));
  }
  return blocks;
}

/** An operation writes through a `Tx`, so it is async; the modules' plain exports are checks (`propertyDefProblem`, …). */
async function operations(): Promise<string[]> {
  const files = globSync('packages/core/src/operations/*.ts', { cwd: REPO }).filter((f) => !f.endsWith('.test.ts')).sort();
  const names: string[] = [];
  for (const f of files) {
    const mod = (await import(`${REPO}${f}`)) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod)) if (typeof value === 'function' && value.constructor.name === 'AsyncFunction') names.push(name);
  }
  return names.sort();
}

const driven = (names: readonly string[]): Set<string> => {
  const text = globSync('tests/sync/*.test.ts', { cwd: REPO }).filter((f) => f !== SELF).flatMap((f) => concurrentBlocks(readFileSync(`${REPO}${f}`, 'utf8'))).join('\n');
  return new Set(names.filter((n) => new RegExp(`(?<![\\w$.])${n}(?![\\w$])`).test(text)));
};

describe('every core operation under concurrent edits (§4 rule 10, ADR 134)', () => {
  it('reads a concurrently block to its closing parenthesis', () => {
    const source = 'await sync.concurrently(async () => {\n  await runOp(mac, updateTask, { id });\n  f(g(x));\n});\nawait runOp(mac, deleteTasks, {});';
    expect(concurrentBlocks(source)).toEqual(['async () => {\n  await runOp(mac, updateTask, { id });\n  f(g(x));\n}']);
  });

  it('each operation is driven inside a concurrently block of tests/sync/, or exempt with its reason', async () => {
    const ops = await operations();
    expect(ops.length).toBeGreaterThan(30);
    const covered = driven(ops);
    const uncovered = ops.filter((n) => !covered.has(n));
    expect(uncovered.filter((n) => !(n in EXEMPT)), 'an operation no two-replica test drives: drive it in tests/sync/, or exempt it with a reason').toEqual([]);
    expect(Object.keys(EXEMPT).filter((n) => !uncovered.includes(n)), 'exempt, but driven (or gone): remove it from EXEMPT').toEqual([]);
    expect(Object.values(EXEMPT).every((reason) => reason.trim().length > 0)).toBe(true);
  });
});
