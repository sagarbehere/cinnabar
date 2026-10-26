// [UI-87] D74: on the phone, a Settings list's item shown as a screen over its list.
import { settingsScreenUnder, type SettingsPhoneScreen } from '@cinnabar/ui/logic';

/** What it reads and sets: the arrangement, and which of Settings' screens is on top. */
export interface SettingsPanelState {
  phone: boolean;
  settings: { phoneScreen: SettingsPhoneScreen };
}

/**
 * A Settings list's cursor chose another item by itself, so the shown one went (deleted here, or by a sync; a rename here keeps it, `tag-list.ts`):
 * the phone goes back from its panel to the list, rather than show another item, or nothing, under the same bar
 * (review F1 of 8e79ec). Keys don't move the selection there (`settingsList`), so nothing else chooses on that screen.
 */
export function shownItemGone(state: SettingsPanelState): void {
  const { settings } = state;
  if (state.phone && settings.phoneScreen === 'panel') settings.phoneScreen = settingsScreenUnder(settings.phoneScreen);
}
