// ADR 163 decision 1: the global setup of Vitest and of the Playwright configs without one of their own. Both call
// the default export before the workers start and its result as the global teardown.
import { startTestRun } from '../../scripts/lib/temp-dir';

export default function runFolder(): () => void {
  return startTestRun();
}
