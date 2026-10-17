<script setup lang="ts">
// A small modal question with a few answers, each with its key ([TREE-11], ADR 044; [UI-67], ADR 105): Enter
// picks the default one, or with none the focused answer; a letter picks its answer, Esc cancels.
import { AlertDialogContent, AlertDialogDescription, AlertDialogOverlay, AlertDialogPortal, AlertDialogRoot, AlertDialogTitle } from 'reka-ui';
import { onMounted, ref } from 'vue';
import { ESCAPE, keyName, QUESTION_KEYS, type AnswerLetter } from '@cinnabar/core';
import { useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, useKeymap } from '../logic/keymap';

export interface ConfirmChoice {
  value: string;
  label: string;
  /** A letter that picks it (declared in core's `QUESTION_KEYS`); the default choice is Enter, and Cancel is Esc. */
  key?: AnswerLetter;
  default?: boolean;
  /** It throws something away (the editor's "Discard", ADR 105): drawn as a destructive answer. */
  danger?: boolean;
}

const props = defineProps<{
  title: string;
  message: string;
  choices: readonly ConfirmChoice[];
  /** What cancelling says ("Keep editing"); "Cancel" by default. */
  cancelLabel?: string | undefined;
}>();
const emit = defineEmits<{ choose: [value: string]; cancel: [] }>();

const buttons = ref<HTMLButtonElement[]>([]);
const cancelButton = ref<HTMLButtonElement>();
/** The default answer's button, found by its value (Vue doesn't promise a `v-for` ref list's order). */
const defaultButton = () => buttons.value.find((b) => b.dataset.value === props.choices.find((c) => c.default)?.value);
// The default answer has the focus; with none, cancelling does (the editor's "Keep editing", [UI-67]).
const focusDefault = () => (defaultButton() ?? cancelButton.value)?.focus();
onMounted(focusDefault);

// [CMD-07] Each key as this platform shows it (ADR 102 decision 5).
const keyText = useKeyText();
const keyLabel = (c: ConfirmChoice) => (c.default ? keyText('Enter') : c.key && keyText(c.key));
const escape = keyText(ESCAPE);

// Its keys (ADR 102): a modal scope from the start, so a key pressed before the focus reaches it is
// still its own, and none reaches the list behind it. A button moved to with Tab presses on Enter.
// Its keys are `QUESTION_KEYS`: as typed, Shift or not; with Mod, Ctrl or Alt none is its own.
const answer = (choice: ConfirmChoice | undefined) => (choice ? () => emit('choose', choice.value) : undefined);
useKeymap({
  layer: 'dialog', modal: true, inFields: true,
  run: bindKeys(QUESTION_KEYS, {
    cancel: () => () => emit('cancel'),
    choose: () => {
      const at = document.activeElement;
      // Another of its buttons moved to with Tab presses itself; else Enter is the default answer (review F1 of d1fe46b: not by a look's class).
      return at instanceof HTMLButtonElement && at.closest('.cf-dialog') && at !== defaultButton() ? undefined : answer(props.choices.find((c) => c.default));
    },
    letter: (keys) => answer(props.choices.find((c) => c.key === keyName(keys))),
  }),
});
</script>

<template>
  <AlertDialogRoot :open="true">
    <AlertDialogPortal>
      <AlertDialogOverlay class="modal-overlay" />
      <!-- Focus goes to the default answer, not (as reka would) to the first button, Cancel. -->
      <AlertDialogContent class="cf-dialog modal-dialog" @escape-key-down.prevent @open-auto-focus.prevent="focusDefault">
        <AlertDialogTitle class="visually-hidden">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription class="cf-message">{{ message }}</AlertDialogDescription>
        <div class="cf-actions">
          <button ref="cancelButton" type="button" class="cf-button" :title="withKey(cancelLabel ?? 'Cancel', escape)" @click="emit('cancel')">{{ cancelLabel ?? 'Cancel' }} <kbd>{{ escape }}</kbd></button>
          <button
            v-for="c in choices"
            :key="c.value"
            ref="buttons"
            :data-value="c.value"
            type="button"
            class="cf-button"
            :class="{ 'button-primary': c.default, danger: c.danger }"
            :title="withKey(c.label, keyLabel(c))"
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

.cf-dialog {
  position: fixed;
  top: 22vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(440px, 92vw);
  padding: 20px;
}

.cf-message {
  margin: 0 0 18px;
  font-size: var(--text-body);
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
  font-size: var(--text-ui);
  cursor: pointer;
}

.cf-button.danger {
  border-color: var(--red);
  background: var(--red);
  color: var(--pane);
  font-weight: 600;
}

.cf-button kbd {
  font-family: var(--font-body);
  font-size: var(--text-key);
  opacity: 0.75;
}
</style>
