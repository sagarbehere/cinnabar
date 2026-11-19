<script setup lang="ts">
// [UI-113] Settings → Notifications' *Background wakes*, on iOS (ADR 208's amendment): what this device's last wakes did,
// newest first, and *Copy*, which the parent starts at the click (iOS allows the clipboard only then).
import { WAKE_WORDS } from '@cinnabar/core';

defineProps<{ lines: readonly string[] }>();
const emit = defineEmits<{ copy: [] }>();
</script>

<template>
  <section class="wake-log" aria-labelledby="wake-log-heading">
    <div class="row">
      <h3 id="wake-log-heading" class="section-label">{{ WAKE_WORDS.heading }}</h3>
      <button v-if="lines.length" type="button" class="button button-small" @click="emit('copy')">Copy</button>
    </div>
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

.lines {
  list-style: none;
}

.lines li + li {
  margin-top: 4px;
}
</style>
