/**
 * npm run docs:gen     regenerate docs/generated/*
 * npm run docs:check   regenerate in memory and fail if anything differs
 */
import { join } from 'node:path';
import { GENERATORS, render } from './docs-gen/generators';
import { regenerate } from './lib/generated';

const DIR = 'docs/generated';
const artifacts = GENERATORS.map((gen) => ({ path: join(DIR, gen.file), render: () => render(gen) }));
const { written, stale } = await regenerate(artifacts, { check: process.argv.includes('--check'), folders: [DIR] });
for (const path of written) console.log(`docs:gen: wrote ${path}`);
if (stale.length > 0) {
  for (const s of stale) console.error(`error: stale generated doc: ${s}`);
  console.error('docs:check failed. Run `npm run docs:gen` and commit the result.');
  process.exit(1);
}
