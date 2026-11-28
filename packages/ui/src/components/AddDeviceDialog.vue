<script setup lang="ts">
// [UI-80] Add a device (ADR 146): the warning first; then the code, until Done or Esc, or the numbered words in its
// place (W); *Copy* copies the code's text (ADR 149). Its keys are a modal scope; the store holds the page, and the text the code holds is core's.
import { useToastHost } from '../logic/toast-host';
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { ADD_DEVICE_KEYS, ADD_DEVICE_WARNING, addDeviceTypeText } from '@cinnabar/core';
import { computed, nextTick, ref, watch } from 'vue';
import { useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, enterRunsDefault, textSelected, useKeymap } from '../logic/keymap';
import { qrModules } from '../logic/qr';
import type { AddDevicePage } from '../logic/screens';
import DialogNote from './DialogNote.vue';
import PhraseWords from './PhraseWords.vue';

const props = defineProps<{
  /** [UI-88] D76: the phone's arrangement, where this sheet, standing where the toasts stand, hosts them: its *Copy* says it copied. */
  phone?: boolean;
  page: AddDevicePage;
  /** The text the code holds (`joinText`). */
  text: string;
  /** This account's recovery phrase, for the words. */
  phrase: string;
  /** This device's relay, named under the code. */
  relay: string;
}>();
const emit = defineEmits<{ 'show-code': []; 'toggle-words': []; close: []; copy: [] }>();
/** [UI-88] D76: on the phone the sheet hosts the toasts its *Copy* makes, which would stand behind it. */
const toasts = ref<HTMLElement>();
useToastHost(
  () => toasts.value,
  () => props.phone === true,
);

const TITLES: Record<AddDevicePage, string> = {
  warning: 'Add a device',
  code: 'Scan with your other device',
  words: 'Your recovery phrase',
};
const qr = computed(() => qrModules(props.text));

const content = ref<{ $el: HTMLElement }>();
const mainButton = ref<HTMLButtonElement>();
watch(
  () => props.page,
  async () => {
    await nextTick();
    content.value?.$el.focus();
  },
  { immediate: true },
);

/** Enter and the filled button: on to the code, or done. */
const next = () => (props.page === 'warning' ? emit('show-code') : emit('close'));
useKeymap({
  layer: 'dialog',
  modal: true,
  inFields: true,
  run: bindKeys(ADD_DEVICE_KEYS, {
    next: () => (enterRunsDefault(content.value?.$el, mainButton.value) ? next : undefined), // another button: its own Enter
    close: () => () => emit('close'),
    words: () => (props.page === 'warning' ? undefined : () => emit('toggle-words')),
    // ADR 149: while no text is selected (then it copies that, as anywhere); the copy starts in the key's handler, which a browser requires.
    copy: () => (props.page === 'warning' || textSelected() ? undefined : () => emit('copy')),
  }),
});

const keyText = useKeyText();
// [UI-86] computed, so they go after a touch and come back with a key while the dialog is open
const enter = computed(() => keyText(ADD_DEVICE_KEYS.next));
const escape = computed(() => keyText(ADD_DEVICE_KEYS.close));
const wordsKey = computed(() => keyText(ADD_DEVICE_KEYS.words));
const copyKey = computed(() => keyText(ADD_DEVICE_KEYS.copy));
const toggleLabel = computed(() => (props.page === 'words' ? 'Show the code' : 'Show the words'));
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent
        ref="content"
        class="add-device-dialog modal-dialog"
        tabindex="-1"
        @escape-key-down.prevent
        @interact-outside.prevent
        @open-auto-focus.prevent
      >
        <div ref="toasts" class="add-device-toasts" />
        <DialogTitle class="modal-title">{{ TITLES[page] }}</DialogTitle>
        <DialogDescription class="visually-hidden"
          >A code holding this account’s recovery phrase and relay, for another device to join it.</DialogDescription
        >

        <DialogNote v-if="page === 'warning'" tone="warn">{{ ADD_DEVICE_WARNING }}</DialogNote>
        <template v-else>
          <svg
            v-if="page === 'code'"
            class="add-device-code"
            :viewBox="`0 0 ${qr.size} ${qr.size}`"
            role="img"
            aria-label="QR code with this account’s recovery phrase and relay"
            shape-rendering="crispEdges"
          >
            <rect class="add-device-light" :width="qr.size" :height="qr.size" />
            <path class="add-device-dark" :d="qr.path" />
          </svg>
          <PhraseWords v-else :phrase="phrase" />
          <p class="add-device-note">{{ addDeviceTypeText(relay) }}</p>
        </template>

        <div class="modal-actions">
          <template v-if="page === 'warning'">
            <button
              type="button"
              class="button dialog-button"
              :title="withKey('Cancel', escape)"
              @click="emit('close')"
            >
              Cancel <kbd v-if="escape">{{ escape }}</kbd>
            </button>
            <button
              ref="mainButton"
              type="button"
              class="button dialog-button button-primary"
              :title="withKey('Show the code', enter)"
              @click="next"
            >
              Show the code <kbd v-if="enter">{{ enter }}</kbd>
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="button dialog-button modal-actions-left"
              :title="withKey(toggleLabel, wordsKey)"
              @click="emit('toggle-words')"
            >
              {{ toggleLabel }} <kbd v-if="wordsKey">{{ wordsKey }}</kbd>
            </button>
            <button type="button" class="button dialog-button" :title="withKey('Copy', copyKey)" @click="emit('copy')">
              Copy <kbd v-if="copyKey">{{ copyKey }}</kbd>
            </button>
            <button
              ref="mainButton"
              type="button"
              class="button dialog-button button-primary"
              :title="withKey('Done', enter)"
              @click="next"
            >
              Done <kbd v-if="enter">{{ enter }}</kbd>
            </button>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.add-device-dialog {
  --dialog-top: 12vh;
}

.add-device-code {
  display: block;
  width: var(--qr-size);
  height: var(--qr-size);
  margin: var(--space-1) auto 0;
  border-radius: var(--radius-control);
}

.add-device-light {
  fill: var(--qr-light);
}

.add-device-dark {
  fill: var(--qr-dark);
}

.add-device-note {
  margin: var(--space-4) 0 0;
  font-size: var(--text-note);
  line-height: var(--leading-reading);
  color: var(--mute);
  overflow-wrap: anywhere;
}

.add-device-toasts:has(.toast) {
  margin-bottom: var(--space-3);
}
</style>
