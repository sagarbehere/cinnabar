<script setup lang="ts">
// [UI-23] Setting sync up (ADR 139, layout A): the two ways on the first page, then each page by page. Enter runs a
// page's main action and Esc goes back a page (closing from the first), through its declared keys; the store decides
// the pages and runs the commands, and holds the error a page shows. The drafts are this dialog's own.
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { ESCAPE, joinReplacesText, PHRASE_WARNING, SYNC_DIALOG_KEYS } from '@cinnabar/core';
import { computed, nextTick, ref, watch } from 'vue';
import { useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, enterRunsDefault, useKeymap } from '../logic/keymap';
import type { SyncPage } from '../logic/screens';
import Icon from './Icon.vue';

const props = defineProps<{
  page: SyncPage;
  /** This account's recovery phrase, shown on the phrase page. */
  phrase: string;
  /** The tasks this device holds, which joining replaces. */
  tasks: number;
  /** Why the page's action didn't run, under its form. */
  error: string | null;
}>();
const emit = defineEmits<{
  choose: [way: 'sync' | 'join'];
  back: [];
  continue: [relay: string];
  start: [relay: string];
  join: [phrase: string, relay: string];
  'export-first': [];
  copy: [];
}>();

const WAYS = [
  { way: 'sync', title: 'Sync this account', note: 'Keep what’s on this device and sync it to your other devices through a relay.', icon: 'sync', key: '1' },
  { way: 'join', title: 'Join an account I use on another device', note: 'Open that account here with its recovery phrase. This device’s own account is replaced.', icon: 'devices', key: '2' },
] as const;
const highlighted = ref<'sync' | 'join'>('sync');
const relay = ref('');
const typedPhrase = ref('');
const words = computed(() => props.phrase.split(' '));
const replaces = computed(() => props.tasks > 0);

const TITLES: Record<SyncPage, string> = { choose: 'Set up sync', relay: 'Sync this account', phrase: 'Your recovery phrase', join: 'Join an account' };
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
  layer: 'dialog', modal: true, inFields: true,
  run: bindKeys(SYNC_DIALOG_KEYS, {
    next: () => (enterRunsDefault(content.value?.$el, mainButton.value) ? next : undefined), // a way's row or another button: its own Enter
    back: () => () => emit('back'),
    down: on('choose', () => (highlighted.value = 'join')),
    up: on('choose', () => (highlighted.value = 'sync')),
    first: on('choose', () => emit('choose', 'sync')),
    second: on('choose', () => emit('choose', 'join')),
    copy: on('phrase', () => emit('copy')),
    exportFirst: () => (props.page === 'join' && replaces.value ? () => emit('export-first') : undefined),
  }),
});

const keyText = useKeyText();
const enter = keyText('Enter');
const escape = keyText(ESCAPE);
const backLabel = computed(() => (props.page === 'choose' ? 'Cancel' : 'Back'));
const mainLabel = computed(() => ({ choose: 'Continue', relay: 'Continue', phrase: 'Start syncing', join: replaces.value ? 'Join and replace' : 'Join' })[props.page]);

// Each page's field has the focus when it opens; the first page, the dialog itself (its rows answer ↑ ↓).
const content = ref<{ $el: HTMLElement }>();
const mainButton = ref<HTMLButtonElement>();
const relayField = ref<HTMLInputElement>();
const phraseField = ref<HTMLTextAreaElement>();
watch(() => props.page, async (page) => {
  await nextTick();
  if (page === 'relay') relayField.value?.focus();
  else if (page === 'join') phraseField.value?.focus();
  else content.value?.$el.focus();
}, { immediate: true });
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent ref="content" class="sd-dialog modal-dialog" tabindex="-1" @escape-key-down.prevent @interact-outside.prevent @open-auto-focus.prevent>
        <div class="sd-head">
          <DialogTitle class="sd-title">{{ TITLES[page] }}</DialogTitle>
          <span v-if="STEPS[page]" class="sd-step">{{ STEPS[page] }}</span>
        </div>
        <DialogDescription class="visually-hidden">Set up sync: sync this account, or join one you use on another device.</DialogDescription>

        <div v-if="page === 'choose'" role="radiogroup" aria-label="How to sync">
          <button
            v-for="w in WAYS" :key="w.way" type="button" role="radio" class="sd-way" :class="{ on: highlighted === w.way }" :aria-checked="highlighted === w.way"
            :title="withKey(w.title, w.key)"
            @click="emit('choose', w.way)"
          >
            <Icon :name="w.icon" :size="18" class="sd-glyph" />
            <span class="sd-way-text"><b>{{ w.title }}</b><span>{{ w.note }}</span></span>
            <kbd>{{ w.key }}</kbd>
          </button>
        </div>

        <template v-else-if="page === 'relay'">
          <label class="sd-label" for="sd-relay">Relay</label>
          <input id="sd-relay" ref="relayField" v-model="relay" class="sd-field form-control" placeholder="wss://sync.example.com" spellcheck="false" autocomplete="off" />
          <p class="sd-note">The server your devices sync through. It only ever holds encrypted data.</p>
        </template>

        <template v-else-if="page === 'phrase'">
          <ol class="sd-phrase" aria-label="Recovery phrase">
            <li v-for="(w, i) in words" :key="i"><span class="sd-n">{{ i + 1 }}</span>{{ w }}</li>
          </ol>
          <p class="sd-warn" role="note"><Icon name="warning" :size="16" class="sd-warn-glyph" />{{ PHRASE_WARNING }}</p>
        </template>

        <template v-else>
          <label class="sd-label" for="sd-phrase">Recovery phrase</label>
          <textarea id="sd-phrase" ref="phraseField" v-model="typedPhrase" class="sd-field form-control sd-words" placeholder="Its words, separated by spaces" spellcheck="false" autocomplete="off" />
          <label class="sd-label sd-gap" for="sd-join-relay">Relay</label>
          <input id="sd-join-relay" v-model="relay" class="sd-field form-control" placeholder="wss://sync.example.com" spellcheck="false" autocomplete="off" />
          <p v-if="replaces" class="sd-info" role="note"><Icon name="info" :size="16" class="sd-info-glyph" />{{ joinReplacesText(tasks) }}</p>
        </template>

        <p v-if="error" class="sd-error" role="alert">{{ error }}</p>

        <div class="sd-actions">
          <button v-if="page === 'phrase'" type="button" class="sd-button sd-left" :title="withKey('Copy', keyText('Mod+C'))" @click="emit('copy')">Copy <kbd>{{ keyText('Mod+C') }}</kbd></button>
          <button v-if="page === 'join' && replaces" type="button" class="sd-button sd-left" :title="withKey('Export first', keyText('Mod+E'))" @click="emit('export-first')">Export first <kbd>{{ keyText('Mod+E') }}</kbd></button>
          <button type="button" class="sd-button" :title="withKey(backLabel, escape)" @click="emit('back')">{{ backLabel }} <kbd>{{ escape }}</kbd></button>
          <button ref="mainButton" type="button" class="sd-button" :class="page === 'join' && replaces ? 'button-danger' : 'button-primary'" :title="withKey(mainLabel, enter)" @click="next">{{ mainLabel }} <kbd>{{ enter }}</kbd></button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
kbd {
  font-family: var(--font-body);
  font-size: var(--text-key);
  opacity: 0.75;
}

.sd-dialog {
  position: fixed;
  top: 18vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(440px, 92vw);
  padding: 20px;
  outline: none;
}

.sd-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 14px;
}

.sd-title {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.sd-step,
.sd-n {
  font-size: var(--text-hint);
  color: var(--mute);
}

.sd-way {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  width: 100%;
  margin-top: 8px;
  padding: 12px 14px;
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

.sd-glyph,
.sd-info-glyph {
  flex: none;
  color: var(--acc);
}

.sd-way-text b {
  display: block;
  margin-bottom: 2px;
  font-size: var(--text-ui);
}

.sd-way-text span {
  font-size: var(--text-note);
  color: var(--mute);
  line-height: 1.4;
}

.sd-way kbd {
  margin-left: auto;
}

.sd-label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--text-note);
  font-weight: 600;
}

.sd-gap {
  margin-top: 14px;
}

.sd-field {
  box-sizing: border-box;
  width: 100%;
}

.sd-words {
  height: 76px;
  padding: 8px 12px;
  resize: none;
  font-family: var(--font-mono);
  font-size: var(--text-note);
  line-height: 1.5;
}

.sd-note {
  margin: 6px 0 0;
  font-size: var(--text-note);
  color: var(--mute);
  line-height: 1.45;
}

.sd-phrase {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px 10px;
  margin: 0;
  padding: 12px;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  font-family: var(--font-mono);
  font-size: var(--text-note);
}

.sd-n {
  display: inline-block;
  width: 18px;
  margin-right: 6px;
  text-align: right;
}

.sd-warn,
.sd-info {
  display: flex;
  gap: 10px;
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  font-size: var(--text-note);
  line-height: 1.45;
}

.sd-warn {
  background: color-mix(in srgb, var(--red) 9%, var(--pane));
}

.sd-warn-glyph {
  flex: none;
  color: var(--red);
}

.sd-info {
  background: var(--acc-soft);
}

.sd-error {
  margin: 10px 0 0;
  font-size: var(--text-note);
  color: var(--red);
}

.sd-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

.sd-left {
  margin-right: auto;
}

.sd-left + .sd-left {
  margin-right: 0;
}

.sd-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  border-width: 1px;
  border-style: solid; /* its colour: the shared looks', or the plain one below */
  border-radius: var(--radius-control);
  font: inherit;
  font-size: var(--text-ui);
  cursor: pointer;
}

.sd-button:not(.button-primary, .button-danger) {
  border-color: var(--line);
  background: var(--pane);
  color: var(--ink);
}
</style>
