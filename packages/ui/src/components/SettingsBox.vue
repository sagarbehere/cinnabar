<script setup lang="ts">
// [UI-58] [UI-65] [PROP-11] A box in a Settings panel (R-26): its title, the sentence and anything
// else that explains it (the slot), and its action (`action`, beside it). `grow` lets the text side
// take the width (a box whose form sits under its sentence, like Rename).
defineProps<{ title: string; grow?: boolean }>();
</script>

<template>
  <div class="box-room">
    <div class="settings-box">
      <div :class="{ grow }">
        <strong>{{ title }}</strong
        ><slot />
      </div>
      <div class="action"><slot name="action" /></div>
    </div>
  </div>
</template>

<style scoped>
.settings-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5);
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
  margin: var(--space-1) 0 0;
  font-size: var(--text-note);
  color: var(--mute);
}

/* B-97, R-353: too narrow for the words beside the button (the phone: a few words to a line): the button goes under
   them, to the right. 440px: a sentence's useful width and the widest button beside it. */
.box-room {
  container: settings-box / inline-size;
}

@container settings-box (width < 440px) {
  .settings-box {
    flex-wrap: wrap;
  }

  .settings-box > :first-child {
    flex: 1 1 100%;
  }

  .action {
    margin-left: auto;
  }
}
</style>
