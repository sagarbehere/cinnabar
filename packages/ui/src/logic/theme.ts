// [UI-02] The theme follows the system setting, with a manual override kept in local-only state.

/** What the theme needs of the local-only state (storage's `LocalState` has it; ui doesn't import storage, ADR 059). */
export interface ThemeStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_KEY = 'theme';

export const resolveTheme = (preference: ThemePreference, systemDark: boolean): 'light' | 'dark' =>
  preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

export interface ThemeHost {
  /** Sets `data-theme` on the document element. */
  setTheme(theme: 'light' | 'dark'): void;
  /** Whether the system prefers dark, and a way to hear when that changes. */
  systemDark(): boolean;
  onSystemChange(listener: () => void): () => void;
}

/** Applies the stored preference now and whenever the system setting changes. Returns a setter. */
export async function startTheme(host: ThemeHost, local: ThemeStore) {
  let preference: ThemePreference = (await local.get<ThemePreference>(THEME_KEY)) ?? 'system';
  const apply = () => host.setTheme(resolveTheme(preference, host.systemDark()));
  apply();
  const stop = host.onSystemChange(apply);
  return {
    get preference() {
      return preference;
    },
    async set(next: ThemePreference) {
      preference = next;
      await local.set(THEME_KEY, next);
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
