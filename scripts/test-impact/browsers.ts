// ADR 067: before its end-to-end steps, each tier launches the browsers it is about to use, with the
// Playwright of the checkout under test, so a missing browser is one clear failure, not a run of
// ESCAPEs (the full run of 7ebef9a, 2026-10-10).
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

export type Browser = 'chromium' | 'webkit';

/** One browser's launch: `error` is Playwright's first line when it didn't launch. */
export interface Launch {
  browser: Browser;
  error?: string;
}

/** The steps that need a browser; the full run leaves them out when one doesn't launch. */
export const BROWSER_STEPS: readonly string[] = ['e2e', 'visual'];

/**
 * The browsers a tier is about to use. `verify:fast` runs end-to-end tests in Chromium only (ADR 042), and the
 * phone project's in WebKit when it chose one (ADR 174); the full run in Chromium and WebKit; the snapshots in Chromium.
 */
export function browsersFor(tier: 'fast' | 'full', will: { e2e: boolean; visual: boolean; phone?: boolean }): Browser[] {
  if (will.e2e) return tier === 'full' || will.phone ? ['chromium', 'webkit'] : ['chromium'];
  return will.visual ? ['chromium'] : [];
}

/**
 * `scripts/check-browsers.ts`'s outcome. It prints its launches as JSON on its last line; anything else
 * (it couldn't start, it crashed) counts as every browser failing, with what it said, so a broken check
 * never passes silently.
 */
export function parseLaunches(browsers: readonly Browser[], out: { stdout: string; stderr: string; status: number | null }): Launch[] {
  const last = out.stdout.trim().split('\n').at(-1) ?? '';
  try {
    const launches = JSON.parse(last) as Launch[];
    if (Array.isArray(launches) && launches.length === browsers.length) return launches;
  } catch {
    // not the check's own output: reported below as a failure of every browser
  }
  const said = `${out.stderr}\n${out.stdout}`.trim().split('\n').find((l) => l.trim()) ?? `exited with ${out.status}`;
  return browsers.map((browser) => ({ browser, error: `the browser check failed: ${said.trim()}` }));
}

/** Launches `browsers` with the Playwright installed in `checkout`, through `scripts/check-browsers.ts` of `repo`. */
export function checkBrowsers(repo: string, checkout: string, browsers: readonly Browser[]): Launch[] {
  if (browsers.length === 0) return [];
  const r = spawnSync('npx', ['tsx', join(repo, 'scripts/check-browsers.ts'), checkout, ...browsers], { cwd: repo, encoding: 'utf8' });
  return parseLaunches(browsers, r);
}

/** What a tier prints when a browser didn't launch, or null when every one did. */
export function browserNote(launches: readonly Launch[], checkout: string): string | null {
  const failed = launches.filter((l) => l.error !== undefined);
  if (failed.length === 0) return null;
  const which = failed.map((l) => `${l.browser} (${l.error})`).join('; ');
  return `Playwright’s browsers didn’t launch: ${which}. Run \`npx playwright install chromium webkit\` in ${checkout}. ` +
    'The end-to-end tests and snapshots didn’t run, so there is no escape, flaky or SLOWER analysis (ADR 067).';
}
