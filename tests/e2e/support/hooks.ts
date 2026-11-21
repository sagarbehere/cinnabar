// The dev build's hooks on `window`, typed as the app declares them (`DevHooks`, apps/app/src/dev.ts; R-107):
// a helper reaches them only through `withHooks`, never by a cast of its own (signature `dev-hook-by-cast`).
import type { JSHandle, Page } from '@playwright/test';
import type { DevHooks } from '../../../apps/app/src/dev';

/** Runs `fn` in the page on its dev hooks, with `arg` (serialisable), and returns what it returns. */
export async function withHooks<R, A = undefined>(
  page: Page,
  fn: (hooks: DevHooks, arg: A) => R | Promise<R>,
  arg?: A,
): Promise<R> {
  const handle = (await page.evaluateHandle(() => window)) as unknown as JSHandle<DevHooks>;
  try {
    // Playwright passes the argument as `Unboxed<A>`, which is `A` for the plain values these helpers send (no handles);
    // TypeScript can't prove that for a generic, so the function's argument is widened here, once.
    return await handle.evaluate(fn as (hooks: DevHooks, arg: unknown) => R | Promise<R>, arg);
  } finally {
    await handle.dispose();
  }
}
