import { describe, expect, it } from 'vitest';
import { browserHost, inSafariTab } from './keep-data';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';

describe('a Safari tab on an iPhone or iPad (ADR 168)', () => {
  it('[UI-40] is read from the navigator: installed by navigator.standalone or the standalone display mode', () => {
    const nav = (standalone?: boolean) => ({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5, ...(standalone === undefined ? {} : { standalone }) }) as Navigator & { standalone?: boolean };
    const display = (standalone: boolean) => ({ matchMedia: (q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }) as MediaQueryList });
    expect(browserHost(nav(), display(false))).toEqual({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5, installed: false });
    expect(browserHost(nav(true), display(false)).installed).toBe(true);
    expect(browserHost(nav(), display(true)).installed).toBe(true);
  });

  it('[UI-40] is Safari on an iPhone, or an iPad asking for the desktop site, not installed', () => {
    expect(inSafariTab({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5, installed: false })).toBe(true);
    expect(inSafariTab({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5, installed: false })).toBe(true);
  });

  it('[UI-40] is not the app installed on the Home Screen, another iOS browser, or a Mac', () => {
    expect(inSafariTab({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5, installed: true })).toBe(false);
    expect(inSafariTab({ userAgent: IPHONE_CHROME, maxTouchPoints: 5, installed: false })).toBe(false);
    expect(inSafariTab({ userAgent: IPAD_DESKTOP, maxTouchPoints: 0, installed: false })).toBe(false);
  });
});
