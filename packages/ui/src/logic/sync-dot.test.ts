import { syncShown } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { SYNC_DOT_SHAPE } from './sync-dot';

describe('the sync dot’s shapes (ADR 143, Q83)', () => {
  it('[UI-76] the states shown without words each have a shape of their own; colour is never the only cue', () => {
    const relay = 'wss://sync.example.com';
    const shownAs = [
      syncShown({ relay: null, paused: false, status: { state: 'none' }, now: 0, timeOf: String }),
      syncShown({ relay, paused: false, status: { state: 'syncing' }, now: 0, timeOf: String }),
      syncShown({ relay, paused: false, status: { state: 'synced', upToDateSince: 0 }, now: 0, timeOf: String }),
    ];
    expect(shownAs.map((s) => [s.tone, s.short])).toEqual([
      ['off', null],
      ['syncing', null],
      ['synced', null],
    ]);
    const shapes = shownAs.map((s) => SYNC_DOT_SHAPE[s.tone]);
    expect(new Set(shapes).size).toBe(shapes.length);
    expect(SYNC_DOT_SHAPE.syncing).toBe('ring-dot'); // Q83: a ring with a dot in it, not animated
  });
});
