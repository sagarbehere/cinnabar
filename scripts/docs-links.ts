/**
 * docs:check's link rules (Q64, ADR 133): ADR back-links and the paths the owner map and ADRs name.
 * Wiring only: the rules are scripts/docs-check/links.ts.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { backLinkProblems, checkedText, indexProblems, indexStatuses, pathProblems, readAdr } from './docs-check/links';

const ADR_DIR = 'docs/adr';
const adrs = readdirSync(ADR_DIR).filter((f) => /^\d{3}-.*\.md$/.test(f) && f !== '000-template.md').map((f) => readAdr(f.slice(0, 3), readFileSync(join(ADR_DIR, f), 'utf8')));
const index = indexStatuses(readFileSync(join(ADR_DIR, 'README.md'), 'utf8'));
const problems = [
  ...indexProblems(adrs, index),
  ...backLinkProblems(adrs, index),
  ...pathProblems(checkedText(readFileSync('docs/architecture.md', 'utf8'), adrs), (p) => existsSync(p)),
];
for (const p of problems) console.error(`docs:check: ${p}`);
if (problems.length) {
  console.error(`docs:check failed: ${problems.length} link problem(s). An ADR that changes another is named back in its Status line and index row (docs/adr/README.md); a path the docs name exists.`);
  process.exit(1);
}
