// [UI-40] The browser's half of keeping the data (ADR 148): what it says now, and asking it. Only where the data
// lasts at all: the desktop app keeps it like any app, and a window that can't store has [UI-73]'s banner instead.
import { isIosSafari, type KeepState, type PlatformName } from '@cinnabar/core';

export interface DataKeeping {
  /** The browser's answer now: `refused` once it said no, by its permission or this launch's last ask. */
  read: () => Promise<KeepState>;
  /** Asks the browser; Firefox may wait for the person's answer. */
  ask: () => Promise<KeepState>;
  /** [UI-40] ADR 168: a Safari tab on an iPhone or iPad, whose data Safari deletes after 7 days without a visit. */
  safariTab: boolean;
  /** [UI-40] ADR 148's amendment: the app installed on an iPhone or iPad, which asks at launch: iOS asks the person nothing. */
  asksAtLaunch: boolean;
}

/** What tells a Safari tab: whether the browser is Safari on iOS, and whether it runs installed. */
export interface BrowserHost {
  /** Safari itself on an iPhone or iPad (`isIosSafari`, core's one reading, R-214). */
  iosSafari: boolean;
  /** An iPhone or an iPad, in any browser (core's `platformName`): iOS asks the person nothing about keeping the data. */
  ios: boolean;
  /** `navigator.standalone` (iOS) or the `display-mode: standalone` media query: running from the Home Screen. */
  installed: boolean;
}

/** The browser's own answers, read at launch, from the one reading of the browser App.vue makes (its user agent and platform, R-138, R-237). */
export const browserHost = (nav: { standalone?: boolean | undefined }, win: Pick<Window, 'matchMedia'>, browser: { platform: PlatformName; userAgent: string }): BrowserHost => ({
  iosSafari: isIosSafari(browser.platform, browser.userAgent), ios: browser.platform === 'iPhone' || browser.platform === 'iPad', installed: nav.standalone === true || win.matchMedia('(display-mode: standalone)').matches,
});

/** [UI-40] ADR 168: an iPhone or iPad, in Safari itself (not Chrome's, Firefox's or Edge's app), not installed. */
export const inSafariTab = (host: BrowserHost): boolean => host.iosSafari && !host.installed;

/** What the app uses of `navigator.storage` and `navigator.permissions`. */
export interface BrowserStorage {
  persisted: () => Promise<boolean>;
  persist: () => Promise<boolean>;
}
export interface BrowserPermissions {
  query: (descriptor: { name: 'persistent-storage' }) => Promise<{ state: string }>;
}

export function browserKeeping(storage: BrowserStorage, permissions: BrowserPermissions | undefined, host: BrowserHost): DataKeeping {
  let refusedThisLaunch = false;
  /** Firefox and Chrome know the permission; Safari refuses the query (a `TypeError`), and then only the asks tell. */
  const denied = async () => {
    if (!permissions) return false;
    const answer = await permissions.query({ name: 'persistent-storage' }).then(
      (status) => status.state,
      (error: unknown) => {
        if (error instanceof TypeError) return 'unknown'; // arch-exception(catch-to-fallback): a browser that doesn't know the permission says nothing about it ([UI-40])
        throw error;
      },
    );
    return answer === 'denied';
  };
  const read = async (): Promise<KeepState> => {
    if (await storage.persisted()) return 'protected';
    return refusedThisLaunch || (await denied()) ? 'refused' : 'unprotected';
  };
  return {
    read,
    safariTab: inSafariTab(host),
    asksAtLaunch: host.ios && host.installed,
    ask: async () => {
      if (await storage.persist()) return 'protected';
      refusedThisLaunch = true;
      return 'refused';
    },
  };
}
