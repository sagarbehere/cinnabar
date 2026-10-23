import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import { BUSY_TEXT, busyShown } from './busy';

describe('a slow job (ADR 177)', () => {
  it('[UI-92] says what the spec says, at a second and at half a minute', () => {
    expect(BUSY_TEXT.working).toBe('Working…');
    expect(BUSY_TEXT.long).toBe(`Still working. If this doesn’t finish, quit and reopen ${APP_DISPLAY_NAME}.`);
  });
});

const importing = { text: 'Importing 42 tasks…', note: 'This can take a minute. Keep the app open.' };

describe('what slow work shows (ADR 177, ADR 182)', () => {
  it('[UI-92] nothing while no work is slow; "Working…" above the toasts after a second, the 30-second words after half a minute', () => {
    expect(busyShown('idle', null)).toEqual({});
    expect(busyShown('working', null)).toEqual({ toast: BUSY_TEXT.working });
    expect(busyShown('long', null)).toEqual({ toast: BUSY_TEXT.long });
  });

  it('[EXP-10] [UI-92] a long command\'s dialog takes "Working…"\'s place, and adds the 30-second words to its own (R-250)', () => {
    expect(busyShown('idle', importing)).toEqual({ dialog: importing });
    expect(busyShown('working', importing)).toEqual({ dialog: importing });
    expect(busyShown('long', importing)).toEqual({ dialog: { ...importing, long: BUSY_TEXT.long } });
  });
});
