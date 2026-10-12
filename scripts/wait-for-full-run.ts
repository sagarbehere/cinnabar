/**
 * npx tsx scripts/wait-for-full-run.ts <name>   wait while a full run holds the lock (ADR 085)
 *
 * The first step of `npm test` and `npm run typecheck`, so a check started by hand can't load the
 * machine under a full run (ADR 065's lock). The full run's own steps go straight on.
 */
import { waitForFullRun } from './test-impact/tier-lock';

await waitForFullRun(process.argv[2] ?? 'this check');
