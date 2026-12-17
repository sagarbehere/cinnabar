/**
 * npm run format / format:check's Rust half: `tsx scripts/format-rust.ts [--check]` runs rustfmt over the shell's crate,
 * or says it skipped where cargo isn't installed (`scripts/lib/format-rust.ts`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { REPO_ROOT } from './lib/paths';
import { findCargo } from './lib/cargo';
import { rustFormatStep } from './lib/format-rust';

const step = rustFormatStep({ check: process.argv.includes('--check'), cargo: findCargo(process.env, existsSync) });
if ('skipped' in step) console.log(step.skipped);
else execFileSync(step.command, step.args, { cwd: REPO_ROOT, stdio: 'inherit' });
