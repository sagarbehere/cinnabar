<script setup lang="ts">
// [UI-113] Settings → Notifications' *Diagnostics*, on iOS (ADR 208's amendment, ADR 223): what this device's last wakes and slow jobs did,
// newest first, *Copy*, which the parent starts at the click (iOS allows the clipboard only then), and *Clear*.
import { WAKE_WORDS } from '@cinnabar/core';
import CommandSwitch from './CommandSwitch.vue';

/** `detailed`: this device's *Detailed timing* switch (ADR 232 decision 5). */
defineProps<{ lines: readonly string[]; detailed: boolean }>();
const emit = defineEmits<{ copy: []; clear: [] }>();
</script>

<template>
  <section class="wake-log" aria-labelledby="wake-log-heading">
    <div class="row">
      <h3 id="wake-log-heading" class="section-label">{{ WAKE_WORDS.heading }}</h3>
      <span v-if="lines.length" class="buttons">
        <button type="button" class="button button-small" @click="emit('copy')">Copy</button>
        <button type="button" class="button button-small" @click="emit('clear')">Clear</button>
      </span>
    </div>
    <label class="row">
      <span>{{ WAKE_WORDS.detailed }}</span>
      <CommandSwitch
        :checked="detailed"
        :label="WAKE_WORDS.detailed"
        on="settings.detailedTimingOn"
        off="settings.detailedTimingOff"
      />
    </label>
    <p class="note">{{ WAKE_WORDS.detailedNote }}</p>
    <ol v-if="lines.length" class="lines">
      <li v-for="(line, i) in lines" :key="i" class="note">{{ line }}</li>
    </ol>
    <p v-else class="note">{{ WAKE_WORDS.none }}</p>
  </section>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.buttons {
  display: flex;
  gap: 8px;
}

.lines {
  list-style: none;
}

.lines li + li {
  margin-top: 4px;
}
</style>
