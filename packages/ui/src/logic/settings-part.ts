// [UI-87] D74: which part of a Settings list and panel (Views, Tags, Properties) is drawn. The desktop draws both side
// by side; the phone, one screen at a time, the list or the selected item's panel. Settings provides it, so the three
// screens' lists and panels follow it without each being told (`SettingsList`, `SettingsPanel`).
import { inject, type InjectionKey } from 'vue';

export type SettingsPart = 'both' | 'list' | 'panel';

export const SETTINGS_PART: InjectionKey<() => SettingsPart> = Symbol('settings part');

/** The part drawn: both, outside a Settings that says otherwise (a story). */
export const useSettingsPart = (): (() => SettingsPart) => inject(SETTINGS_PART, () => 'both');
