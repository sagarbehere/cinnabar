// [UI-02] [CMD-49] This device's theme: one of these, kept only on the device ([DATA-13]).
import { localValue } from '../local-value';

const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
/** As kept, a device's own (a join carries it, ADR 140); anything else reads as none, so the system's is followed. */
export const THEME = localValue<ThemePreference>('theme', 'device', (v) => THEME_PREFERENCES.find((p) => p === v));
