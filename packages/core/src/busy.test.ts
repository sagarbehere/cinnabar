import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from './app-info';
import { BUSY_TEXT } from './busy';

describe('a slow job (ADR 177)', () => {
  it('[UI-92] says what the spec says, at a second and at half a minute', () => {
    expect(BUSY_TEXT.working).toBe('Working…');
    expect(BUSY_TEXT.long).toBe(`Still working. If this doesn’t finish, quit and reopen ${APP_DISPLAY_NAME}.`);
  });
});
