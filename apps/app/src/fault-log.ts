// [UI-73] How the app writes a storage fault to the console (`App.vue`'s `onFault`), and any other error storage
// reports (a sync's, another window's: `storage.ts`, ADR 052), and the detail the dev hook's faults carry
// (`dev.ts`): the end-to-end fixture fails a test on either line unless the dev hook raised it
// (`tests/e2e/support/fixtures.ts`), so they share these words.
export const FAULT_LOG = 'storage fault';
export const ERROR_LOG = 'storage or sync error';
export const DEV_HOOK_FAULT = 'raised by the dev hook';
/** ADR 186 decision 2: how a dev build writes a queued job over its ceilings (`jobCeilings`, `dev.ts`); the fixture fails the test on it. */
export const CEILING_LOG = 'a job over its ceilings';
/** ADR 186 decision 2: how many frames after a job ends the rows drawn are still its own (`jobCosts`); the fixture waits as long before it judges the test's last job. */
export const JUDGED_AFTER_FRAMES = 2;
