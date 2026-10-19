<script setup lang="ts">
// [UI-58] [UI-65] [PROP-11] A box in a Settings panel (R-26): its title, the sentence and anything
// else that explains it (the slot), and its action (`action`, beside it). `grow` lets the text side
// take the width (a box whose form sits under its sentence, like Rename).
defineProps<{ title: string; grow?: boolean }>();
</script>

<template>
  <div class="settings-box">
    <div :class="{ grow }"><strong>{{ title }}</strong><slot /></div>
    <div class="action"><slot name="action" /></div>
  </div>
</template>

<style scoped>
.settings-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius-box);
  background: var(--pane);
}

.action {
  flex: none;
  white-space: nowrap; /* its button keeps to one line; the sentence wraps instead */
}

.grow {
  flex: 1;
  min-width: 0;
}

:slotted(p) {
  margin: 4px 0 0;
  font-size: var(--text-note);
  color: var(--mute);
}
</style>
