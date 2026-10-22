// ADR 174 decision 4: the phone project's tests run in WebKit, where the coverage map can't be recorded (it is
// Chromium's), so the chooser can't pick them by what they cover. Until it can (B-45), verify:fast runs all of them
// whenever it runs end-to-end tests: a few dozen at most.
/** The Playwright projects that run in WebKit: the full run's WebKit handling (faults, kept traces) covers both. */
const WEBKIT_PROJECTS: readonly string[] = ['webkit', 'phone'];
export const inWebKit = (project: string): boolean => WEBKIT_PROJECTS.includes(project);

/** Whether a fast run ran this result's test: the phone project's, when it ran it whole; else what it chose. */
export function ranInFastRun(project: string, ranPhone: boolean, chosen: () => boolean): boolean {
  return (project === 'phone' && ranPhone) || chosen();
}
