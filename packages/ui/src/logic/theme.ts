// [UI-02] The theme follows the system setting, with a manual override kept in local-only state (`startDeviceValue`).
import { THEME } from '@cinnabar/core';
import type { ThemePreference } from '@cinnabar/core';
import { startDeviceValue, type LocalStore } from './device-value';

export type { ThemePreference };

/** [UI-22] [CMD-49] The choices, in this order and these words, in Settings and the Theme picker. */
export const THEME_CHOICES: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Follow the system' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export const resolveTheme = (preference: ThemePreference, systemDark: boolean): 'light' | 'dark' =>
  preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

export interface ThemeHost {
  /** Sets `data-theme` on the document element. */
  setTheme: (theme: 'light' | 'dark') => void;
  /** Whether the system prefers dark, and a way to hear when that changes. */
  systemDark: () => boolean;
  onSystemChange: (listener: () => void) => () => void;
}

/** Applies the kept preference now and whenever it or the system setting changes. */
export async function startTheme(host: ThemeHost, local: LocalStore) {
  const theme = await startDeviceValue(local, THEME, 'system', (preference) => host.setTheme(resolveTheme(preference, host.systemDark())));
  host.onSystemChange(() => host.setTheme(resolveTheme(theme.value, host.systemDark())));
  return theme;
}

/** The browser implementation of ThemeHost. */
export const browserThemeHost = (doc: Document, win: Window): ThemeHost => {
  const media = win.matchMedia('(prefers-color-scheme: dark)');
  return {
    setTheme: (theme) => doc.documentElement.setAttribute('data-theme', theme),
    systemDark: () => media.matches,
    onSystemChange: (listener) => {
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    },
  };
};
