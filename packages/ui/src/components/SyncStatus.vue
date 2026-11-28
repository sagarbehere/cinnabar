<script setup lang="ts">
// [UI-76] The sync status: its dot, with its short words beside it for Paused, Can't reach the relay and the problems;
// its full words are its name and tooltip, and the short ones also go to a live region that stays in place, so they're
// announced. A click, a tap or Enter runs *Sync status*. Drawn in the sidebar's footer and, on the phone, in a view's bar
// beside "⋯" (B-110), where the sidebar is under the list.
import { syncTitle, type SyncShown } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';
import SyncDot from './SyncDot.vue';

defineProps<{ sync: SyncShown }>();
</script>

<template>
  <span class="sync-status-box">
    <CommandButton command="sync.status" :label="syncTitle(sync)" icon class="sync-status bare-button press-box">
      <SyncDot :tone="sync.tone" /><span v-if="sync.short" class="sync-short">{{ sync.short }}</span>
    </CommandButton>
    <span class="visually-hidden" aria-live="polite">{{ sync.short ?? '' }}</span>
  </span>
</template>

<style scoped>
.sync-status-box {
  display: flex;
  align-items: center;
  min-width: 0;
}

.sync-status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  /* [UI-32] a finger's press under one (`.press-box`'s, which this rule would override); its words still shrink to it */
  min-width: var(--press-min);
  padding: var(--space-1);
  border-radius: var(--radius-control);
  font: inherit;
  color: inherit;
}

.sync-short {
  overflow: hidden;
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
