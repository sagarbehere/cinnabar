// ADR 174 decision 4: verify:fast runs the phone project too when a chosen target holds a test tagged for the phone.
import { PHONE_TITLE } from '../../tests/e2e/support/phone';

/** Whether any target (a spec file, or `file:line`) is in a file whose text holds a `@phone` test. */
export function choosesPhoneTests(targets: readonly string[], read: (file: string) => string | null): boolean {
  const files = new Set(targets.map((t) => t.replace(/:\d+$/, '')));
  return [...files].some((f) => PHONE_TITLE.test(read(f) ?? ''));
}

/** The Playwright projects verify:fast runs: Chromium, and the phone's when a chosen target holds a phone test. */
export const fastProjects = (phone: boolean): string[] => ['--project=chromium', ...(phone ? ['--project=phone'] : [])];
