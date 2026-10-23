<script setup lang="ts">
// [EXP-10] ADR 182: what a long command is doing ("Importing 42 tasks…") and how long it may take, from its job's turn
// until it ends. No buttons and no keys: keys wait their turn behind it ([CMD-47]); the backdrop takes a press, which
// does nothing. `long`: [UI-92]'s second words, after 30 seconds, in place of the toasts' "Working…". The ring turns by
// a `transform` animation, which the browser runs off the main thread, so it keeps turning while the work holds the page.
defineProps<{ text: string; note: string; long?: string | undefined }>();
</script>

<template>
  <div class="modal-overlay" @pointerdown.prevent @click.prevent />
  <div class="modal-dialog working-dialog" role="status" aria-live="polite" aria-label="Working">
    <span class="working-ring" aria-hidden="true" />
    <div>
      <p class="working-text">{{ text }}</p>
      <p class="working-note">{{ note }}</p>
      <p v-if="long" class="working-note">{{ long }}</p>
    </div>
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
  display: flex;
  gap: 14px;
  align-items: flex-start;
}

.working-ring {
  flex: none;
  width: var(--spinner);
  height: var(--spinner);
  margin-top: 1px;
  border: 2px solid var(--line);
  border-top-color: var(--ink);
  border-radius: 50%;
  animation: working-turn 0.9s linear infinite;
}

@keyframes working-turn {
  to {
    transform: rotate(1turn);
  }
}

@media (prefers-reduced-motion: reduce) {
  .working-ring {
    animation: none;
    border-top-color: var(--line);
  }
}

.working-text {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
  line-height: 1.4;
}

.working-note {
  margin: 6px 0 0;
  font-size: var(--text-body);
  line-height: 1.4;
}
</style>
