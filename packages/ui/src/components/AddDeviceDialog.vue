<script setup lang="ts">
// [UI-80] Add a device (ADR 146): the warning first; then the code, until Done or Esc, or the numbered words in its
// place (W); *Copy* copies the code's text (ADR 149). Its keys are a modal scope; the store holds the page, and the text the code holds is core's.
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { ADD_DEVICE_KEYS, ADD_DEVICE_WARNING, addDeviceTypeText } from '@cinnabar/core';
import { computed, nextTick, ref, watch } from 'vue';
import { useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, enterRunsDefault, useKeymap } from '../logic/keymap';
import { qrModules } from '../logic/qr';
import type { AddDevicePage } from '../logic/screens';
import DialogNote from './DialogNote.vue';
import PhraseWords from './PhraseWords.vue';

const props = defineProps<{
  page: AddDevicePage;
  /** The text the code holds (`joinText`). */
  text: string;
  /** This account's recovery phrase, for the words. */
  phrase: string;
  /** This device's relay, named under the code. */
  relay: string;
}>();
const emit = defineEmits<{ 'show-code': []; 'toggle-words': []; close: []; copy: [] }>();

const TITLES: Record<AddDevicePage, string> = { warning: 'Add a device', code: 'Scan with your other device', words: 'Your recovery phrase' };
const qr = computed(() => qrModules(props.text));

const content = ref<{ $el: HTMLElement }>();
const mainButton = ref<HTMLButtonElement>();
watch(() => props.page, async () => {
  await nextTick();
  content.value?.$el.focus();
}, { immediate: true });

/** Enter and the filled button: on to the code, or done. */
const next = () => (props.page === 'warning' ? emit('show-code') : emit('close'));
useKeymap({
  layer: 'dialog', modal: true, inFields: true,
  run: bindKeys(ADD_DEVICE_KEYS, {
    next: () => (enterRunsDefault(content.value?.$el, mainButton.value) ? next : undefined), // another button: its own Enter
    close: () => () => emit('close'),
    words: () => (props.page === 'warning' ? undefined : () => emit('toggle-words')),
    // ADR 149: while no text is selected (then it copies that, as anywhere); the copy starts in the key's handler, which a browser requires.
    copy: () => (props.page === 'warning' || document.getSelection()?.isCollapsed === false ? undefined : () => emit('copy')),
  }),
});

const keyText = useKeyText();
const enter = keyText(ADD_DEVICE_KEYS.next);
const escape = keyText(ADD_DEVICE_KEYS.close);
const wordsKey = keyText(ADD_DEVICE_KEYS.words);
const copyKey = keyText(ADD_DEVICE_KEYS.copy);
const toggleLabel = computed(() => (props.page === 'words' ? 'Show the code' : 'Show the words'));
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent ref="content" class="ad-dialog modal-dialog" tabindex="-1" @escape-key-down.prevent @interact-outside.prevent @open-auto-focus.prevent>
        <DialogTitle class="ad-title">{{ TITLES[page] }}</DialogTitle>
        <DialogDescription class="visually-hidden">A code holding this account’s recovery phrase and relay, for another device to join it.</DialogDescription>

        <DialogNote v-if="page === 'warning'" tone="warn">{{ ADD_DEVICE_WARNING }}</DialogNote>
        <template v-else>
          <svg v-if="page === 'code'" class="ad-code" :viewBox="`0 0 ${qr.size} ${qr.size}`" role="img" aria-label="QR code with this account’s recovery phrase and relay" shape-rendering="crispEdges">
            <rect class="ad-light" :width="qr.size" :height="qr.size" />
            <path class="ad-dark" :d="qr.path" />
          </svg>
          <PhraseWords v-else :phrase="phrase" />
          <p class="ad-note">{{ addDeviceTypeText(relay) }}</p>
        </template>

        <div class="ad-actions">
          <template v-if="page === 'warning'">
            <button type="button" class="button dialog-button" :title="withKey('Cancel', escape)" @click="emit('close')">Cancel <kbd>{{ escape }}</kbd></button>
            <button ref="mainButton" type="button" class="button dialog-button button-primary" :title="withKey('Show the code', enter)" @click="next">Show the code <kbd>{{ enter }}</kbd></button>
          </template>
          <template v-else>
            <button type="button" class="button dialog-button ad-left" :title="withKey(toggleLabel, wordsKey)" @click="emit('toggle-words')">{{ toggleLabel }} <kbd>{{ wordsKey }}</kbd></button>
            <button type="button" class="button dialog-button" :title="withKey('Copy', copyKey)" @click="emit('copy')">Copy <kbd>{{ copyKey }}</kbd></button>
            <button ref="mainButton" type="button" class="button dialog-button button-primary" :title="withKey('Done', enter)" @click="next">Done <kbd>{{ enter }}</kbd></button>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.ad-dialog {
  position: fixed;
  top: 12vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(var(--dialog-w), 92vw);
  padding: 20px;
  outline: none;
}

.ad-title {
  margin: 0 0 14px;
  font-size: var(--text-body);
  font-weight: 600;
}

.ad-code {
  display: block;
  width: 232px;
  height: 232px;
  margin: 4px auto 0;
  border-radius: var(--radius-control);
}

.ad-light {
  fill: var(--qr-light);
}

.ad-dark {
  fill: var(--qr-dark);
}

.ad-note {
  margin: 14px 0 0;
  font-size: var(--text-note);
  line-height: 1.45;
  color: var(--mute);
  overflow-wrap: anywhere;
}

.ad-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

.ad-left {
  margin-right: auto;
}
</style>
