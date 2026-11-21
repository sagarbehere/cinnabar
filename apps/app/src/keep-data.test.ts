import { describe, expect, it } from 'vitest';
import { browserFacts, inSafariTab } from './keep-data';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';

describe('a Safari tab on an iPhone or iPad (ADR 168)', () => {
  it("[UI-40] is read from the navigator: Safari by core's isIosSafari, installed by navigator.standalone or the standalone display mode", () => {
    const nav = (userAgent: string, standalone?: boolean) =>
      ({ userAgent, maxTouchPoints: 5, ...(standalone === undefined ? {} : { standalone }) }) as Navigator & {
        standalone?: boolean;
      };
    const display = (standalone: boolean) => ({
      matchMedia: (q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }) as MediaQueryList,
    });
    expect(browserFacts(nav(IPHONE_SAFARI), display(false), { platform: 'iPhone', userAgent: IPHONE_SAFARI })).toEqual({
      iosSafari: true,
      ios: true,
      installed: false,
    });
    expect(
      browserFacts(nav(IPAD_DESKTOP), display(false), { platform: 'iPad', userAgent: IPAD_DESKTOP }).iosSafari,
    ).toBe(true);
    expect(
      browserFacts(nav(IPHONE_CHROME), display(false), { platform: 'iPhone', userAgent: IPHONE_CHROME }).iosSafari,
    ).toBe(false);
    expect(
      browserFacts(nav(IPAD_DESKTOP), display(false), { platform: 'Mac', userAgent: IPAD_DESKTOP }).iosSafari,
    ).toBe(false);
    // [UI-40] ADR 148's amendment: an iPhone or iPad in any browser, Chrome's included; a Mac isn't
    expect([
      browserFacts(nav(IPHONE_CHROME), display(false), { platform: 'iPhone', userAgent: IPHONE_CHROME }).ios,
      browserFacts(nav(IPAD_DESKTOP), display(false), { platform: 'iPad', userAgent: IPAD_DESKTOP }).ios,
      browserFacts(nav(IPAD_DESKTOP), display(false), { platform: 'Mac', userAgent: IPAD_DESKTOP }).ios,
    ]).toEqual([true, true, false]);
    expect(
      browserFacts(nav(IPHONE_SAFARI, true), display(false), { platform: 'iPhone', userAgent: IPHONE_SAFARI })
        .installed,
    ).toBe(true);
    expect(
      browserFacts(nav(IPHONE_SAFARI), display(true), { platform: 'iPhone', userAgent: IPHONE_SAFARI }).installed,
    ).toBe(true);
  });

  it("[UI-40] is Safari, not installed: the app on the Home Screen isn't one", () => {
    expect([
      inSafariTab({ iosSafari: true, ios: true, installed: false }),
      inSafariTab({ iosSafari: true, ios: true, installed: true }),
      inSafariTab({ iosSafari: false, ios: false, installed: false }),
    ]).toEqual([true, false, false]);
  });
});
