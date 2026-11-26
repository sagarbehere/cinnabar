/** `npm run test:rust`: the shell's Rust unit tests, or why they are skipped here (`scripts/lib/rust-tests.ts`). */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import { findCargo } from './lib/format-rust';
import { REPO_ROOT } from './lib/paths';
import { rustTestStep } from './lib/rust-tests';

const step = rustTestStep({ platform: platform(), cargo: findCargo(process.env, existsSync), root: REPO_ROOT });
if ('skipped' in step) console.log(step.skipped);
else execFileSync(step.command, step.args, { cwd: step.cwd, env: { ...process.env, ...step.env }, stdio: 'inherit' });
