import { describe, expect, it } from 'vitest';
import { clearedStorageText, readShellMark, shellMarkText } from './cleared-storage';

describe('the shell’s mark and the cleared-storage screen (ADR 211)', () => {
  it('[UI-111] the mark’s text reads back as the relay it was written with, or none', () => {
    expect(readShellMark(shellMarkText('wss://relay.example'))).toEqual({ relay: 'wss://relay.example' });
    expect(readShellMark(shellMarkText(null))).toEqual({ relay: null });
  });

  it('[UI-111] a mark that isn’t one, or names no usable relay, reads as holding none, never throwing', () => {
    for (const text of ['', 'not json', '[]', '{}', '{"relay":3}', '{"relay":"not a relay"}'])
      expect(readShellMark(text)).toEqual({ relay: null });
  });

  it('[UI-111] D170: with a relay it says where the account still is; without one, that its tasks can’t come back; the OS by name', () => {
    expect(clearedStorageText('iOS', { relay: 'wss://relay.example' })).toBe(
      'This device’s data was cleared, by iOS or by you. Your account is still on the relay and your other devices.',
    );
    expect(clearedStorageText('macOS', { relay: null })).toBe(
      'This device’s data was cleared, by macOS or by you. This device wasn’t syncing, so its tasks can’t come back.',
    );
  });
});
