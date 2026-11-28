<script setup lang="ts">
// [EXP-10] ADR 182: what a long command is doing ("Importing 42 tasks…") and how long it may take, from its job's turn
// until it ends. No buttons and no keys: keys wait their turn behind it ([CMD-47]); the backdrop takes a press, which
// does nothing. `long`: [UI-92]'s second words, after 30 seconds, in place of the toasts' "Working…". The ring: `WorkingRing`.
import WorkingRing from './WorkingRing.vue';

defineProps<{ text: string; note: string; long?: string | undefined }>();
</script>

<template>
  <div class="modal-overlay" @pointerdown.prevent @click.prevent />
  <div class="modal-dialog working-dialog" role="status" aria-live="polite" aria-label="Working">
    <WorkingRing class="ring" />
    <div>
      <p class="working-text">{{ text }}</p>
      <p class="working-note">{{ note }}</p>
      <p v-if="long" class="working-note">{{ long }}</p>
    </div>
  </div>
</template>

<style scoped>
.working-dialog {
  --dialog-top: 22vh;

  display: flex;
  gap: var(--space-4);
  align-items: flex-start;
}

.ring {
  margin-top: 1px;
}

.working-text {
  margin: 0;
  font-size: var(--text-body);
  font-weight: var(--weight-strong);
  line-height: var(--leading-text);
}

.working-note {
  margin: var(--space-2) 0 0;
  font-size: var(--text-body);
  line-height: var(--leading-text);
}
</style>
