<script setup lang="ts">
// [UI-23] Setting sync up (ADR 139, layout A): the two ways on the first page, then each page by page. Enter runs a
// page's main action and Esc goes back a page (closing from the first), through its declared keys; the store decides
// the pages and runs the commands, and holds the error a page shows. The drafts are this dialog's own.
import { useToastHost } from '../logic/toast-host';
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import {
  joinFields,
  JOIN_PASTE_NOTE,
  JOIN_PHRASE_PLACEHOLDER,
  joinReplacesText,
  PHRASE_WARNING,
  readJoinText,
  SCAN_FAILED,
  SCAN_HINT,
  SCAN_UNAVAILABLE,
  SYNC_DIALOG_KEYS,
} from '@cinnabar/core';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useCommand, useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, enterRunsDefault, useKeymap } from '../logic/keymap';
import { scanCamera, type CameraHost, type ScanEnd } from '../logic/qr-scan';
import type { SyncPage } from '../logic/screens';
import DialogNote from './DialogNote.vue';
import ExportFirstButton from './ExportFirstButton.vue';
import Icon from './Icon.vue';
import PhraseWords from './PhraseWords.vue';

const props = defineProps<{
  /** [UI-88] D76: the phone's arrangement, where this sheet, standing where the toasts stand, hosts them: its *Copy* says it copied. */
  phone?: boolean;
  page: SyncPage;
  /** This account's recovery phrase, shown on the phrase page. */
  phrase: string;
  /** The tasks this device holds, which joining replaces. */
  tasks: number;
  /** Why the page's action didn't run, under its form. */
  error: string | null;
  /** [UI-23] ADR 171: the camera Join's scanner reads, in a browser that has one and in the iOS app (ADR 207); none in the Mac app, which shows codes. */
  camera?: CameraHost | null | undefined;
}>();
const emit = defineEmits<{
  choose: [way: 'sync' | 'join'];
  back: [];
  continue: [relay: string];
  start: [relay: string];
  join: [phrase: string, relay: string];
  copy: [];
}>();
/** [UI-88] D76: on the phone the sheet hosts the toasts its *Copy* makes, which would stand behind it. */
const toasts = ref<HTMLElement>();
useToastHost(
  () => toasts.value,
  () => props.phone === true,
);
const { run } = useCommand();

const WAYS = [
  {
    way: 'sync',
    title: 'Sync this account',
    note: 'Keep what’s on this device and sync it to your other devices through a relay.',
    icon: 'sync',
    key: SYNC_DIALOG_KEYS.first,
  },
  {
    way: 'join',
    title: 'Join an account I use on another device',
    note: 'Open that account here with its recovery phrase. This device’s own account is replaced.',
    icon: 'devices',
    key: SYNC_DIALOG_KEYS.second,
  },
] as const;
const highlighted = ref<'sync' | 'join'>('sync');
const relay = ref('');
const typedPhrase = ref('');
const replaces = computed(() => props.tasks > 0);

// [UI-23] ADR 171: Join's scanner. A code this app made fills the phrase and the relay; Join stays the person's click.
const video = ref<HTMLVideoElement>();
const scanning = ref<{ stop: () => void } | null>(null);
const scanProblem = ref<string | null>(null);
async function startScan() {
  if (!props.camera || scanning.value) return;
  scanProblem.value = null;
  scanning.value = { stop: () => undefined };
  await nextTick();
  if (!video.value) {
    scanning.value = null; // the page went before the picture showed
    return;
  }
  const scan = scanCamera(video.value, (text) => readJoinText(text) !== null, props.camera);
  scanning.value = scan;
  const end = await scan.ended;
  scanning.value = null;
  if (typeof end === 'object' && 'read' in end) {
    const read = readJoinText(end.read);
    if (read) [typedPhrase.value, relay.value] = [read.phrase, read.relay];
  } else if (end !== 'stopped') scanProblem.value = scanWords(end); // the browser's reason isn't the person's to read
  await nextTick(); // the fields are back on the page
  if (typeof end === 'object' && 'read' in end) mainButton.value?.focus();
  else phraseField.value?.focus();
}
/** [UI-23] What the page says when a scan couldn't end in a read (R-231): each way, its words; the type holds every way to one. */
function scanWords(end: Exclude<ScanEnd, 'stopped' | { read: string }>): string {
  if ('failed' in end) return SCAN_FAILED;
  if ('unavailable' in end) return SCAN_UNAVAILABLE;
  return end satisfies never;
}
/** [UI-23] A copied *Add a device* code pasted (or typed) into either field fills both, so the page shows what *Join* will use. */
function split(edited: 'phrase' | 'relay') {
  ({ phrase: typedPhrase.value, relay: relay.value } = joinFields(
    { phrase: typedPhrase.value, relay: relay.value },
    edited,
  ));
}
const stopScan = () => scanning.value?.stop();
onBeforeUnmount(stopScan);
watch(() => props.page, stopScan);

const TITLES: Record<SyncPage, string> = {
  choose: 'Set up sync',
  relay: 'Sync this account',
  phrase: 'Your recovery phrase',
  join: 'Join an account',
};
const STEPS: Partial<Record<SyncPage, string>> = { relay: '1 of 2', phrase: '2 of 2' };

/** The page's main action: Enter, and its filled button. */
function next() {
  if (props.page === 'choose') emit('choose', highlighted.value);
  else if (props.page === 'relay') emit('continue', relay.value);
  else if (props.page === 'phrase') emit('start', relay.value);
  else emit('join', typedPhrase.value, relay.value);
}
const on = (page: SyncPage, act: () => unknown) => () => (props.page === page ? act : undefined);

// Its keys (ADR 102): a modal scope, so none reaches the screen behind it; a page's keys only on that page, so
// a digit or an arrow typed in a field is the field's.
useKeymap({
  layer: 'dialog',
  modal: true,
  inFields: true,
  run: bindKeys(SYNC_DIALOG_KEYS, {
    // a way's row or another button: its own Enter; while scanning, Enter does nothing (no Join behind the camera, review F1 of da3f013)
    next: () =>
      !enterRunsDefault(content.value?.$el, mainButton.value) ? undefined : scanning.value ? () => undefined : next, // a focused button keeps its Enter, Cancel too
    back: () => () => (scanning.value ? stopScan() : emit('back')), // [UI-23] while scanning, Esc stops the camera
    down: on('choose', () => (highlighted.value = 'join')),
    up: on('choose', () => (highlighted.value = 'sync')),
    first: on('choose', () => emit('choose', 'sync')),
    second: on('choose', () => emit('choose', 'join')),
    copy: on('phrase', () => emit('copy')),
    exportFirst: () => (props.page === 'join' && replaces.value ? () => run('data.export', {}) : undefined), // [EXP-01] ADR 164
  }),
});

const keyText = useKeyText();
// [UI-86] computed, so they go after a touch and come back with a key while the dialog is open
const enter = computed(() => keyText(SYNC_DIALOG_KEYS.next));
const escape = computed(() => keyText(SYNC_DIALOG_KEYS.back));
const backLabel = computed(() => (props.page === 'choose' || scanning.value ? 'Cancel' : 'Back'));
const mainLabel = computed(
  () =>
    ({
      choose: 'Continue',
      relay: 'Continue',
      phrase: 'Start syncing',
      join: replaces.value ? 'Join and replace' : 'Join',
    })[props.page],
);

// Each page's field has the focus when it opens; the first page, the dialog itself (its rows answer ↑ ↓).
const content = ref<{ $el: HTMLElement }>();
const mainButton = ref<HTMLButtonElement>();
const relayField = ref<HTMLInputElement>();
const phraseField = ref<HTMLTextAreaElement>();
watch(
  () => props.page,
  async (page) => {
    await nextTick();
    if (page === 'relay') relayField.value?.focus();
    else if (page === 'join') phraseField.value?.focus();
    else content.value?.$el.focus();
  },
  { immediate: true },
);
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent
        ref="content"
        class="sd-dialog modal-dialog"
        tabindex="-1"
        @escape-key-down.prevent
        @interact-outside.prevent
        @open-auto-focus.prevent
      >
        <div ref="toasts" class="sd-toasts" />
        <div class="sd-head">
          <DialogTitle class="modal-title">{{ TITLES[page] }}</DialogTitle>
          <span v-if="STEPS[page]" class="sd-step">{{ STEPS[page] }}</span>
        </div>
        <DialogDescription class="visually-hidden"
          >Set up sync: sync this account, or join one you use on another device.</DialogDescription
        >

        <div v-if="page === 'choose'" role="radiogroup" aria-label="How to sync">
          <button
            v-for="w in WAYS"
            :key="w.way"
            type="button"
            role="radio"
            class="sd-way"
            :class="{ on: highlighted === w.way }"
            :aria-checked="highlighted === w.way"
            :title="withKey(w.title, keyText(w.key))"
            @click="emit('choose', w.way)"
          >
            <Icon :name="w.icon" size="m" class="sd-glyph" />
            <span class="sd-way-text"
              ><b>{{ w.title }}</b
              ><span>{{ w.note }}</span></span
            >
            <kbd v-if="keyText(w.key)">{{ keyText(w.key) }}</kbd>
          </button>
        </div>

        <template v-else-if="page === 'relay'">
          <label class="sd-label" for="sd-relay">Relay</label>
          <input
            id="sd-relay"
            ref="relayField"
            v-model="relay"
            class="sd-field form-control"
            placeholder="wss://sync.example.com"
            spellcheck="false"
            autocomplete="off"
          />
          <p class="sd-note">The server your devices sync through. It only ever holds encrypted data.</p>
        </template>

        <template v-else-if="page === 'phrase'">
          <PhraseWords :phrase="phrase" />
          <DialogNote tone="warn">{{ PHRASE_WARNING }}</DialogNote>
        </template>

        <div v-else-if="scanning" class="sd-scan">
          <video ref="video" class="sd-video" playsinline muted autoplay aria-label="The camera’s picture" />
          <p class="sd-note">{{ SCAN_HINT }}</p>
        </div>

        <template v-else>
          <button v-if="camera" type="button" class="button button-small sd-scan-button" @click="startScan">
            Scan the code
          </button>
          <DialogNote v-if="scanProblem" tone="info">{{ scanProblem }}</DialogNote>
          <label class="sd-label" for="sd-phrase">Recovery phrase</label>
          <textarea
            id="sd-phrase"
            ref="phraseField"
            v-model="typedPhrase"
            class="sd-field form-control sd-words"
            :placeholder="JOIN_PHRASE_PLACEHOLDER"
            spellcheck="false"
            autocomplete="off"
            @input="split('phrase')"
          />
          <label class="sd-label sd-gap" for="sd-join-relay">Relay</label>
          <input
            id="sd-join-relay"
            v-model="relay"
            class="sd-field form-control"
            placeholder="wss://sync.example.com"
            spellcheck="false"
            autocomplete="off"
            @input="split('relay')"
          />
          <p class="sd-note">{{ JOIN_PASTE_NOTE }}</p>
          <DialogNote v-if="replaces" tone="info">{{ joinReplacesText(tasks) }}</DialogNote>
        </template>

        <p v-if="error" class="sd-error" role="alert">{{ error }}</p>

        <div class="modal-actions">
          <button
            v-if="page === 'phrase'"
            type="button"
            class="button dialog-button modal-actions-left"
            :title="withKey('Copy', keyText(SYNC_DIALOG_KEYS.copy))"
            @click="emit('copy')"
          >
            Copy <kbd v-if="keyText(SYNC_DIALOG_KEYS.copy)">{{ keyText(SYNC_DIALOG_KEYS.copy) }}</kbd>
          </button>
          <ExportFirstButton
            v-if="page === 'join' && replaces"
            class="modal-actions-left"
            :keys="SYNC_DIALOG_KEYS.exportFirst"
          />
          <button
            type="button"
            class="button dialog-button"
            :title="withKey(backLabel, escape)"
            @click="scanning ? stopScan() : emit('back')"
          >
            {{ backLabel }} <kbd v-if="escape">{{ escape }}</kbd>
          </button>
          <button
            v-if="!scanning"
            ref="mainButton"
            type="button"
            class="button dialog-button"
            :class="page === 'join' && replaces ? 'button-danger' : 'button-primary'"
            :title="withKey(mainLabel, enter)"
            @click="next"
          >
            {{ mainLabel }} <kbd v-if="enter">{{ enter }}</kbd>
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.sd-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: var(--space-4);
}

.sd-head .modal-title {
  margin: 0; /* in the head's row, beside the step */
}

.sd-step {
  font-size: var(--text-hint);
  color: var(--mute);
}

.sd-way {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  width: 100%;
  margin-top: var(--space-2);
  padding: var(--space-3) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.sd-way.on {
  border-color: var(--acc);
  background: var(--row-sel);
}

.sd-glyph {
  flex: none;
  color: var(--acc);
}

.sd-way-text b {
  display: block;
  margin-bottom: var(--space-half);
  font-size: var(--text-ui);
}

.sd-way-text span {
  font-size: var(--text-note);
  color: var(--mute);
  line-height: var(--leading-text);
}

.sd-way kbd {
  margin-left: auto;
}

.sd-label {
  display: block;
  margin-bottom: var(--space-2);
  font-size: var(--text-note);
  font-weight: var(--weight-strong);
}

.sd-gap {
  margin-top: var(--space-4);
}

.sd-field {
  box-sizing: border-box;
  width: 100%;
}

.sd-words {
  height: var(--phrase-box-h);
  padding: var(--space-2) var(--space-3);
  resize: none;
  font-family: var(--font-mono);
  font-size: var(--text-field-phrase);
  line-height: var(--leading-reading);
}

.sd-scan-button {
  margin-bottom: var(--space-4);
}

/* [UI-23] ADR 171: the camera's picture while Join's scanner looks for a code, as wide as the fields. */
.sd-video {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--shade);
  object-fit: cover;
}

.sd-note {
  margin: var(--space-2) 0 0;
  font-size: var(--text-note);
  color: var(--mute);
  line-height: var(--leading-reading);
}

.sd-error {
  margin: var(--space-3) 0 0;
  font-size: var(--text-note);
  color: var(--red);
}

.sd-toasts:has(.toast) {
  margin-bottom: var(--space-3);
}
</style>
