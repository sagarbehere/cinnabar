<script setup lang="ts">
// [UI-76] The sync status's dot (ADR 143): its shape is the status's (`SYNC_DOT_SHAPE`, Q83), its colour amber when the
// person needs to know. Its words are beside it or in its control's name, and the states shown without words differ by
// shape, so the colour is never the only cue.
import type { SyncTone } from '@cinnabar/core';
import { SYNC_DOT_SHAPE } from '../logic/sync-dot';

defineProps<{ tone: SyncTone }>();
</script>

<template>
  <span class="sync-dot" :class="[tone, SYNC_DOT_SHAPE[tone]]" aria-hidden="true" />
</template>

<style scoped>
.sync-dot {
  flex: none;
  width: var(--status-dot);
  height: var(--status-dot);
  box-sizing: border-box;
  border-radius: 50%;
  color: var(--mute);
}

.ring {
  border: 1.5px solid currentcolor;
}

/* A ring with a dot in it: the border, a gap (the padding), and the background drawn only in the middle. */
.ring-dot {
  border: 1px solid currentcolor;
  padding: 1.5px;
  background: currentcolor;
  background-clip: content-box;
}

.dot {
  background: currentcolor;
}

.syncing {
  color: var(--sync-busy);
}

.synced {
  color: var(--sync-ok);
}

.attention {
  color: var(--sync-attention);
}
</style>
