/**
 * docs:check's link rules (Q64, ADR 133): ADR back-links and the paths the owner map and ADRs name; the owner map's
 * entry points, each declared in a file its row names (Q84), and every product module named by a row; and the reading set's size budget (ADR 134). Wiring only:
 * the rules are scripts/docs-check/links.ts, owners.ts and budget.ts.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  budgetProblems,
  FILE_CAPS_KB,
  namedDocs,
  READING_SET_KB,
  referenceProblems,
  wholeDocs,
} from './docs-check/budget';
import {
  backLinkProblems,
  checkedText,
  decisionProblems,
  indexProblems,
  indexStatuses,
  pathProblems,
  readAdr,
} from './docs-check/links';
import {
  filesAt,
  OWNER_MAP,
  outsideRows,
  ownerProblems,
  ownerRows,
  UNNAMED_MODULES,
  unnamedModuleProblems,
} from './docs-check/owners';
import { git } from './lib/git';
import { readSources, REPO_ROOT } from './lib/paths';

const ADR_DIR = join(REPO_ROOT, 'docs/adr'); // R-225: from the repository, whatever the working directory
const inRepo = (p: string) => join(REPO_ROOT, p);
const adrs = readdirSync(ADR_DIR)
  .filter((f) => /^\d{3}-.*\.md$/.test(f) && f !== '000-template.md')
  .map((f) => readAdr(f.slice(0, 3), readFileSync(join(ADR_DIR, f), 'utf8')));
const index = indexStatuses(readFileSync(join(ADR_DIR, 'README.md'), 'utf8'));
const architecture = readFileSync(inRepo('docs/architecture.md'), 'utf8');
const code = readSources(REPO_ROOT, ['{apps,packages,scripts,tests,infra}/**/*.{ts,vue,mjs,js,rs}']);
const commandIds = new Set(
  [...readFileSync(inRepo('packages/core/src/commands/args.ts'), 'utf8').matchAll(/^ {2}'([a-z]+\.[\w.]+)':/gm)].map(
    (m) => m[1] as string,
  ),
);
const named = namedDocs(readFileSync(inRepo('CLAUDE.md'), 'utf8')); // the reading set and the reference documents, as CLAUDE.md names them
const wholeText = (p: string) => (p === OWNER_MAP ? outsideRows : (t: string) => t)(readFileSync(inRepo(p), 'utf8'));
const problems = [
  ...indexProblems(adrs, index),
  ...backLinkProblems(adrs, index),
  ...decisionProblems(adrs),
  ...pathProblems(
    checkedText(
      architecture,
      adrs,
      wholeDocs(named)
        .filter((p) => existsSync(inRepo(p)))
        .map((p) => ({ source: p, text: wholeText(p) })),
    ),
    (p) => existsSync(inRepo(p)),
  ),
];
const tracked = git(['ls-files'], { cwd: REPO_ROOT })
  .split('\n')
  .filter(Boolean)
  .map((path) => ({ path })); // what git tracks, not what a folder happens to hold
const rows = ownerRows(readFileSync(inRepo(OWNER_MAP), 'utf8'), (s) => commandIds.has(s));
const owners = ownerProblems(rows, {
  files: (p) => filesAt(code, p).map((f) => f.content),
  exists: (p) => filesAt(tracked, p).length > 0,
});
const unnamed = unnamedModuleProblems(
  rows,
  tracked.map((f) => f.path),
  UNNAMED_MODULES,
);
const budget = [
  ...budgetProblems((p) => (existsSync(inRepo(p)) ? statSync(inRepo(p)).size : null), {
    files: named.files,
    totalKb: READING_SET_KB,
    capsKb: FILE_CAPS_KB,
  }),
  ...referenceProblems((p) => (existsSync(inRepo(p)) ? readFileSync(inRepo(p), 'utf8') : ''), named),
];
for (const p of problems) console.error(`docs:check: ${p}`);
for (const p of owners) console.error(`docs:check: ${p}`);
for (const p of unnamed) console.error(`docs:check: ${p}`);
for (const p of budget) console.error(`docs:check: ${p}`);
if (problems.length) {
  console.error(
    `docs:check failed: ${problems.length} link problem(s). An ADR that changes another is named back in its Status line and index row (docs/adr/README.md); a path the docs name exists.`,
  );
}
if (owners.length)
  console.error(
    `docs:check failed: ${owners.length} owner-map entry point(s) not where the row says (Q84): name the file that declares it in the row, or correct the name.`,
  );
if (unnamed.length)
  console.error(
    `docs:check failed: ${unnamed.length} product module(s) the owner map doesn't name, or an excuse that no longer holds: every module is named by its concept's row (docs/owners.md).`,
  );
if (budget.length)
  console.error(
    `docs:check failed: ${budget.length} problem(s) with the reading set's budget or its reference documents (ADR 134).`,
  );
if (problems.length || owners.length || unnamed.length || budget.length) process.exit(1);
