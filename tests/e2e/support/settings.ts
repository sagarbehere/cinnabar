import type { Page } from '@playwright/test';

/** [UI-58] The view the app holds as selected in Settings → Views (the store's, not the list's). */
export const selectedSettingsView = (page: Page): Promise<string | null> =>
  page.evaluate(() => (window as unknown as { __cinnabar: { state: { settings: { selectedViewId: string | null } } } }).__cinnabar.state.settings.selectedViewId);
