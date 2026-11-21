/**
 * npx tsx scripts/arch/test-names.ts   name a straight apostrophe inside a single-quoted test name (ADR 085)
 *
 * The first step of `npm run typecheck`: such a name doesn't parse, and the type checker reports it as
 * a syntax error some lines away. This runs the one signature (`test-name-apostrophe`, which
 * `arch:check` also counts) over the test files, so the plain message comes first.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitLines } from '../lib/git';
import { scanFile, signaturesFor } from './scan';
import { SIGNATURES } from './signatures';
import { REPO_ROOT as repo } from '../lib/paths';

const signature = SIGNATURES.find((s) => s.id === 'test-name-apostrophe');
if (!signature)
  throw new Error('test-names: the signature test-name-apostrophe is gone from scripts/arch/signatures.ts');
// Tracked and new files; a tracked file deleted in the working tree is skipped.
const files = gitLines(['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: repo }).filter(
  (f) => signaturesFor(f, [signature]).length > 0 && existsSync(join(repo, f)),
);
const hits = files.flatMap((f) => scanFile(f, readFileSync(join(repo, f), 'utf8'), [signature]).hits);
for (const h of hits) console.error(`${h.file}:${h.line}: ${signature.owner}`);
process.exit(hits.length ? 1 : 0);
