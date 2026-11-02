<script setup lang="ts">
// [EXP-10] [UI-92] The ring that turns while work is slow: beside a long command's words in its dialog, and beside the
// toasts' "Working…". It turns by a `transform` animation, which the browser runs off the main thread, so it keeps
// turning while the work holds the page; still and whole when the device asks for reduced motion. Its colours are the
// place's: the track and the turning arc (`--ring-track`, `--ring-head`), the dialog's by default.
</script>

<template>
  <span class="working-ring" aria-hidden="true" />
</template>

<style scoped>
.working-ring {
  flex: none;
  width: var(--spinner);
  height: var(--spinner);
  border: 2px solid var(--ring-track, var(--line));
  border-top-color: var(--ring-head, var(--ink));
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
    border-top-color: var(--ring-track, var(--line));
  }
}
</style>
