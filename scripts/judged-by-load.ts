/**
 * tsx scripts/judged-by-load.ts <command> [args…]   run a performance budget's command, judged by the machine's load
 *
 * ADR 217: a failure while the machine was busy runs again once it is quiet (Playwright only the tests that failed), so
 * a budget never fails on the load. Exits 0 when it passed, 1 when it failed on a quiet machine, 2 when the machine never
 * ran quiet (unmeasured). The settings, and the variables that tune them, are in `scripts/lib/load-limits.ts`.
 */
import { spawn } from 'node:child_process';
import { judgedByLoad, machineJudge, retryArgs, verdictNote, verdictPassed } from './test-impact/load-judge';

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('judged-by-load: name the command to run');

const run = (argv: readonly string[]): Promise<boolean> =>
  new Promise((done) => {
    spawn(command, [...argv], { stdio: 'inherit' })
      .on('error', (e) => {
        console.error(`judged-by-load: ${command} didn't start: ${e.message}`);
        done(false);
      })
      .on('close', (code) => done(code === 0));
  });

const judge = machineJudge((load) =>
  console.log(`judged-by-load: failed at a load of ${load.toFixed(1)}; the machine is quiet now, so it runs again`),
);
const verdict = await judgedByLoad((retry) => run(retry ? retryArgs(args) : args), judge);
const note = verdictNote(command, verdict, judge.busy);
if (note) console.log(`judged-by-load: ${note}`);
process.exit(verdictPassed(verdict) ? 0 : verdict.kind === 'unmeasured' ? 2 : 1);
