<script setup lang="ts">
// [EXP-10] ADR 182: what a long command is doing ("Importing 42 tasks…"), from its job's turn until it ends. No
// buttons and no keys: keys wait their turn behind it ([CMD-47]); the backdrop takes a press, which does nothing.
// `long`: [UI-92]'s second words, after 30 seconds, in place of the toasts' "Working…".
defineProps<{ text: string; long?: string | undefined }>();
</script>

<template>
  <div class="modal-overlay" @pointerdown.prevent @click.prevent />
  <div class="modal-dialog working-dialog" role="status" aria-live="polite" aria-label="Working">
    <p class="working-text">{{ text }}</p>
    <p v-if="long" class="working-long">{{ long }}</p>
  </div>
</template>

<style scoped>
.working-dialog {
  position: fixed;
  top: 22vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(var(--dialog-w), 92vw);
  padding: 20px;
}

.working-text {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
  line-height: 1.4;
}

.working-long {
  margin: 8px 0 0;
  font-size: var(--text-body);
  line-height: 1.4;
}
</style>
