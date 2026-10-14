// [UI-73] How the app writes a storage fault to the console (`App.vue`'s `onFault`), and the detail the
// dev hook's faults carry (`dev.ts`): the end-to-end fixture fails a test on such a line unless the
// dev hook raised it (`tests/e2e/support/fixtures.ts`), so the three share these words.
export const FAULT_LOG = 'storage fault';
export const DEV_HOOK_FAULT = 'raised by the dev hook';
