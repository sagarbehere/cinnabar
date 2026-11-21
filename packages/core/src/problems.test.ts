import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import { BANNER_TEXT, couldNotFinish, FATAL_RELOADS, FATAL_TEXT } from './problems';

describe('problems (ADR 052)', () => {
  it('[UI-73] the screens, the banners and the plain toast say what the spec says', () => {
    expect(FATAL_TEXT['needs-newer-version']).toBe(`Your data needs a newer version of ${APP_DISPLAY_NAME}.`);
    expect(FATAL_TEXT['other-version-open']).toBe(
      `Another version of ${APP_DISPLAY_NAME} has this data open. Close it to continue.`,
    );
    expect(FATAL_TEXT['held-elsewhere']).toBe(
      `Another window of ${APP_DISPLAY_NAME} is holding your data. Close it, or restart the browser, then reopen ${APP_DISPLAY_NAME}.`,
    );
    expect(FATAL_TEXT['cannot-open']).toBe(`${APP_DISPLAY_NAME} couldn’t open your data.`);
    expect(BANNER_TEXT.runtime).toBe(
      `Something went wrong saving your data. Recent changes may not be saved. Quit and reopen ${APP_DISPLAY_NAME}.`,
    );
    expect(BANNER_TEXT.volatile).toBe('This window can’t store data permanently: changes are lost when it closes.');
    expect(couldNotFinish('Set do date')).toBe('Couldn’t finish “Set do date”.');
  });

  it('[UI-73] [CMD-53] Reload is offered after an erase that ended in this window, whether it erased nothing or couldn’t keep the new account; no other message offers it', () => {
    expect(
      Object.entries(FATAL_RELOADS)
        .filter(([, reloads]) => reloads)
        .map(([kind]) => kind),
    ).toEqual(['erase-failed', 'erase-unfinished']);
    expect(FATAL_TEXT['erase-unfinished']).toBe('This device’s data was erased, but its new account couldn’t be kept.');
  });
});
