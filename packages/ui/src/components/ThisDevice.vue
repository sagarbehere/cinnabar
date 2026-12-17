<script setup lang="ts">
// [UI-120] ADR 255: a setting kept on this device only says so in its label, with this pill; a Settings section that
// has one starts with the sentence (`sentence`) saying that every other setting applies to all the account's devices.
import { THIS_DEVICE } from '../logic/this-device';

defineProps<{ sentence?: boolean }>();
</script>

<template>
  <p v-if="sentence" class="sentence">
    Settings apply to all your devices, except those marked <span class="pill">{{ THIS_DEVICE }}</span
    >.
  </p>
  <span v-else class="pill">{{ THIS_DEVICE }}</span>
</template>

<style scoped>
/* A chip's look (Chip.vue): the pill marks a setting, it isn't one */
.pill {
  margin-inline: var(--space-2) var(--space-half);
  padding: var(--space-half) var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--chip);
  color: var(--mute);
  font-size: var(--text-chip);
  white-space: nowrap;
}

.sentence {
  margin: 0 0 var(--space-4);
  font-size: var(--text-note);
  color: var(--mute);
}

.sentence .pill {
  margin-inline: var(--space-1) 0;
}
</style>
