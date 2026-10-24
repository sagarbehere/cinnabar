// [UI-02] The theme follows the system setting, with a manual override kept in local-only state.
// The preference is held here only, reactively, so Settings reads it from its host (R-11).
import { readLocal, THEME, writeLocal } from '@cinnabar/core';
import type { ThemePreference } from '@cinnabar/core';
import { shallowRef } from 'vue';

/** What the theme and the text size need of the local-only state (storage's `LocalState` has it; ui doesn't import storage, ADR 059). */
export interface LocalStore {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
}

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

/** Applies the stored preference now and whenever the system setting changes. Returns a setter. */
export async function startTheme(host: ThemeHost, local: LocalStore) {
  /** As kept; none kept, or one that doesn't read, follows the system. */
  const kept = async (): Promise<ThemePreference> => (await readLocal(local, THEME)) ?? 'system';
  const preference = shallowRef<ThemePreference>(await kept());
  const apply = () => host.setTheme(resolveTheme(preference.value, host.systemDark()));
  apply();
  const stop = host.onSystemChange(apply);
  return {
    /** Reactive: a computed or a template that reads it follows a change. */
    get preference() {
      return preference.value;
    },
    async set(next: ThemePreference) {
      preference.value = next;
      await writeLocal(local, THEME, next);
      apply();
    },
    /** ADR 167: the preference as kept now, which another window may have changed. */
    async follow() {
      preference.value = await kept();
      apply();
    },
    stop,
  };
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
