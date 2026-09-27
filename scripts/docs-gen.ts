/**
 * npm run docs:gen     regenerate docs/generated/*
 * npm run docs:check   regenerate in memory and fail if anything differs
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GENERATORS, render } from './docs-gen/generators';

const DIR = 'docs/generated';
const check = process.argv.includes('--check');
const stale: string[] = [];

for (const gen of GENERATORS) {
  const path = join(DIR, gen.file);
  const next = await render(gen);
  const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (current === next) continue;
  if (check) stale.push(path);
  else {
    writeFileSync(path, next);
    console.log(`docs:gen: wrote ${path}`);
  }
}

const expected = new Set(GENERATORS.map((g) => g.file));
for (const f of readdirSync(DIR)) {
  if (!expected.has(f)) stale.push(`${join(DIR, f)} (not produced by any generator)`);
}

if (stale.length > 0) {
  for (const s of stale) console.error(`error: stale generated doc: ${s}`);
  console.error('docs:check failed. Run `npm run docs:gen` and commit the result.');
  process.exit(1);
}
