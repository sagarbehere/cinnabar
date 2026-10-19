<script setup lang="ts">
// [UI-76] The sync status's dot (ADR 143): a ring while not syncing (off or paused, [UI-78]), filled while it does, amber when the person needs
// to know. Its words are always beside it or in its control's name, so the colour is never the only cue.
import type { SyncTone } from '@cinnabar/core';

defineProps<{ tone: SyncTone }>();
</script>

<template>
  <span class="sync-dot" :class="tone" aria-hidden="true" />
</template>

<style scoped>
.sync-dot {
  flex: none;
  width: 7px;
  height: 7px;
  box-sizing: border-box;
  border-radius: 50%;
}

.off,
.paused {
  border: 1.5px solid var(--mute);
}

.syncing {
  background: var(--sync-busy);
}

.synced {
  background: var(--sync-ok);
}

.attention {
  background: var(--sync-attention);
}
</style>
