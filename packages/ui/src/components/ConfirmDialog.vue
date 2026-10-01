<script setup lang="ts">
// A small modal question with a few answers, each with its key ([TREE-11], ADR 044): Enter picks
// the default one, a letter picks its answer, Esc cancels.
import { AlertDialogContent, AlertDialogDescription, AlertDialogOverlay, AlertDialogPortal, AlertDialogRoot, AlertDialogTitle, VisuallyHidden } from 'reka-ui';
import { onBeforeUnmount, onMounted, ref } from 'vue';

export interface ConfirmChoice {
  value: string;
  label: string;
  /** A letter that picks it; the default choice is Enter, and Cancel is Esc. */
  key?: string;
  default?: boolean;
}

const props = defineProps<{ title: string; message: string; choices: readonly ConfirmChoice[] }>();
const emit = defineEmits<{ choose: [value: string]; cancel: [] }>();

const buttons = ref<HTMLButtonElement[]>([]);
const focusDefault = () => buttons.value[props.choices.findIndex((c) => c.default)]?.focus();
onMounted(() => {
  focusDefault();
  // On the window, from the start: a key pressed before focus reaches the dialog is still its own.
  window.addEventListener('keydown', onKey, { capture: true });
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, { capture: true }));

const keyLabel = (c: ConfirmChoice) => (c.default ? '⏎' : c.key);

function onKey(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Tab') return;
  // The keys it handles go no further: an Esc or Enter must not also reach the list behind it.
  if (e.key === 'Enter' && e.target instanceof HTMLButtonElement && e.target.closest('.cf-dialog') && !e.target.classList.contains('primary')) {
    e.stopPropagation(); // a button moved to with Tab: Enter presses it
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    emit('cancel');
    return;
  }
  const choice = e.key === 'Enter' ? props.choices.find((c) => c.default) : props.choices.find((c) => c.key?.toLowerCase() === e.key.toLowerCase());
  if (!choice) return;
  e.preventDefault();
  e.stopPropagation();
  emit('choose', choice.value);
}
</script>

<template>
  <AlertDialogRoot :open="true">
    <AlertDialogPortal>
      <AlertDialogOverlay class="cf-overlay" />
      <!-- Focus goes to the default answer, not (as reka would) to the first button, Cancel. -->
      <AlertDialogContent class="cf-dialog" @escape-key-down.prevent @open-auto-focus.prevent="focusDefault">
        <VisuallyHidden><AlertDialogTitle>{{ title }}</AlertDialogTitle></VisuallyHidden>
        <AlertDialogDescription class="cf-message">{{ message }}</AlertDialogDescription>
        <div class="cf-actions">
          <button type="button" class="cf-button" :title="`Cancel (Esc)`" @click="emit('cancel')">Cancel <kbd>Esc</kbd></button>
          <button
            v-for="c in choices"
            :key="c.value"
            ref="buttons"
            type="button"
            class="cf-button"
            :class="{ primary: c.default }"
            :title="keyLabel(c) ? `${c.label} (${keyLabel(c)})` : c.label"
            @click="emit('choose', c.value)"
          >
            {{ c.label }} <kbd v-if="keyLabel(c)">{{ keyLabel(c) }}</kbd>
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

<style>
.cf-overlay {
  position: fixed;
  inset: 0;
  background: var(--ink);
  opacity: 0.18;
  z-index: 40;
}

.cf-dialog {
  position: fixed;
  top: 22vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(440px, 92vw);
  padding: 20px;
  background: var(--pane);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  box-shadow: 0 16px 48px var(--line);
  z-index: 41;
}

.cf-message {
  margin: 0 0 18px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}

.cf-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.cf-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.cf-button.primary {
  border-color: var(--acc);
  background: var(--acc);
  color: var(--bg);
  font-weight: 600;
}

.cf-button kbd {
  font-family: var(--font-body);
  font-size: 12px;
  opacity: 0.75;
}
</style>
