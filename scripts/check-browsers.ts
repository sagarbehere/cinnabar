/**
 * tsx scripts/check-browsers.ts <checkout> <browser>...   launch each browser and close it (ADR 067)
 *
 * Uses the Playwright installed in <checkout> (the full run's checkout can have another version), so
 * the launch finds exactly the binaries that checkout's tests would use. Prints the launches as JSON on
 * its last line; exits 1 if any didn't launch. The tiers read it through `checkBrowsers()`.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type * as Playwright from '@playwright/test';
import type { Browser, Launch } from './test-impact/browsers';

const [checkout, ...browsers] = process.argv.slice(2) as [string, ...Browser[]];
const playwright = createRequire(join(checkout, 'package.json'))('@playwright/test') as typeof Playwright;
const launches: Launch[] = [];
for (const browser of browsers) {
  try {
    await (await playwright[browser].launch()).close();
    launches.push({ browser });
  } catch (e) {
    launches.push({ browser, error: String((e as Error).message).split('\n')[0] ?? String(e) });
  }
}
console.log(JSON.stringify(launches));
process.exit(launches.every((l) => l.error === undefined) ? 0 : 1);
