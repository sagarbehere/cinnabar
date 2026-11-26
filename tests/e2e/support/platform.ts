// What the browsers under test say they run on (R-138, review F1 of 09645d9). The app reads its keys from the user
// agent (`platformName`, `keyPlatform` in core), and Playwright's devices name an OS of their own (Desktop Chrome
// Windows, Desktop Safari a Mac) whatever the host is. Each project's user agent names the host's instead, so both
// browsers take one platform's keys on a machine, and the tests press and read those keys from the same reading.
import { keyPlatform, platformName, type KeyPlatform } from '../../../packages/core/src/device';

/** The host's part of a user agent: what a browser on this machine would say. */
const HOST_OS =
  (
    { darwin: 'Macintosh; Intel Mac OS X 10_15_7', win32: 'Windows NT 10.0; Win64; x64' } as Partial<
      Record<NodeJS.Platform, string>
    >
  )[process.platform] ?? 'X11; Linux x86_64';

/** `userAgent` with its system part (the first parentheses) the host's. */
export const hostUserAgent = (userAgent: string): string => userAgent.replace(/\([^)]*\)/, `(${HOST_OS})`);

/** The keys the app takes and shows in the browsers under test. */
export const HOST_KEYS: KeyPlatform = keyPlatform(platformName(hostUserAgent('Mozilla/5.0 ()'), 0));
