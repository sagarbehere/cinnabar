/**
 * docs:check's link rules (Q64, ADR 133): ADR back-links and the paths the owner map and ADRs name; and the reading
 * set's size budget (ADR 134). Wiring only: the rules are scripts/docs-check/links.ts and budget.ts.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { budgetProblems, WHOLE_DOCS } from './docs-check/budget';
import { backLinkProblems, checkedText, indexProblems, indexStatuses, pathProblems, readAdr } from './docs-check/links';

const ADR_DIR = 'docs/adr';
const adrs = readdirSync(ADR_DIR).filter((f) => /^\d{3}-.*\.md$/.test(f) && f !== '000-template.md').map((f) => readAdr(f.slice(0, 3), readFileSync(join(ADR_DIR, f), 'utf8')));
const index = indexStatuses(readFileSync(join(ADR_DIR, 'README.md'), 'utf8'));
const problems = [
  ...indexProblems(adrs, index),
  ...backLinkProblems(adrs, index),
  ...pathProblems(
    checkedText(readFileSync('docs/architecture.md', 'utf8'), adrs, WHOLE_DOCS.filter((p) => existsSync(p)).map((p) => ({ source: p, text: readFileSync(p, 'utf8') }))),
    (p) => existsSync(p),
  ),
];
const budget = budgetProblems((p) => (existsSync(p) ? statSync(p).size : null));
for (const p of problems) console.error(`docs:check: ${p}`);
for (const p of budget) console.error(`docs:check: ${p}`);
if (problems.length) {
  console.error(`docs:check failed: ${problems.length} link problem(s). An ADR that changes another is named back in its Status line and index row (docs/adr/README.md); a path the docs name exists.`);
}
if (budget.length) console.error(`docs:check failed: ${budget.length} file(s) of the reading set over budget or missing (ADR 134).`);
if (problems.length || budget.length) process.exit(1);
