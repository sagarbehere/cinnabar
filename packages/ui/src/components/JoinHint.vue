<script setup lang="ts">
// [UI-23] ADR 139 decision 5: the empty list's one line for someone who already uses the app elsewhere; its link
// opens the sync dialog (the command `sync.setUp`, so its key and its click are one).
import { JOIN_HINT } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';
</script>

<template>
  <p class="join-hint">
    {{ JOIN_HINT.before
    }}<CommandButton command="sync.setUp" :label="JOIN_HINT.link" class="text-button">{{
      JOIN_HINT.link
    }}</CommandButton
    >{{ JOIN_HINT.after }}
  </p>
</template>

<style scoped>
.join-hint {
  margin: var(--space-4) 0 0;
  padding-left: var(--row-check);
  font-size: var(--text-hint);
  color: var(--mute);
}
</style>
