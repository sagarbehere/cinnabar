// [UI-76] The sync dot's shape for each status (ADR 143, Q83): colour is never the only cue, so the states shown
// without words differ by shape too. Off and paused are a ring; syncing a ring with a dot in it; synced and attention
// a filled dot (attention always has its words beside it).
import type { SyncTone } from '@cinnabar/core';

export type SyncDotShape = 'ring' | 'ring-dot' | 'dot';

export const SYNC_DOT_SHAPE: Readonly<Record<SyncTone, SyncDotShape>> = {
  off: 'ring',
  paused: 'ring',
  syncing: 'ring-dot',
  synced: 'dot',
  attention: 'dot',
};
