<script setup lang="ts">
// Settings → Properties (mock: paper-properties). Built-in fields are listed but locked ([PROP-04]).
import { computed, ref, watch } from 'vue';
import { plural } from '@cinnabar/core';
import { builtinPropertyRows } from '../logic/fields';
import { useEnterKey } from '../logic/keymap';
import { movedOption, recoloredOption, relabelledOption, withNewOption, withoutOption, type OptionDraft } from '../logic/property-options';
import Icon from './Icon.vue';
import SettingsList from './SettingsList.vue';

export interface EditableProperty {
  id: string;
  key: string;
  name: string;
  type: string;
  options: { id: string; label: string; color?: string }[];
  show_as_chip: boolean;
  /** [PROP-13] What "Show as a chip by default" does, naming the views that choose their own (core's `chipDefaultNote`). */
  chipNote: string;
  inherited: boolean;
  /** [PROP-22] Set when the key breaks [DATA-26]: why, and that a rename fixes it. */
  problem?: string;
}
export interface PropertyUsageInfo {
  tasks: number;
  views: readonly string[];
  /** Tasks per option id. */
  optionCounts: Record<string, number>;
}
export interface TypePreview {
  type: string;
  values: number;
  failures: number;
  safe: boolean;
  /** [PROP-08] Views whose raw SQL reads the key, when the stored form changes. */
  rawSql: string | null;
}

// [PROP-04] Key, type and deletion are locked; [PROP-17] inheritance is the user's choice where it means something.
const BUILTIN = builtinPropertyRows();
/** [PROP-22] */
const RESERVED_KEY = 'The app now uses this key; give it a new one';
const TYPES: [string, string][] = [
  ['text', 'Text'], ['long_text', 'Long text'], ['number', 'Number'], ['duration', 'Duration'], ['date', 'Date'],
  ['boolean', 'Checkbox'], ['select', 'Select, ordered'], ['multi_select', 'Multi-select'], ['url', 'Link'],
];

const props = defineProps<{
  properties: EditableProperty[];
  selectedKey: string | null;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  /** A message to show next to the key field (e.g. a rename that was refused). */
  keyError?: string | null;
  /** [PROP-24] The rename asks first: views still use the new key. */
  keyConfirm?: { key: string; newKey: string; text: string } | null;
  /** [PROP-17] Which built-in fields are inherited by subtasks. */
  builtinInherited?: Readonly<Record<string, boolean>> | undefined;
}>();
const emit = defineEmits<{
  select: [key: string];
  create: [];
  /** Options without an id are new; core assigns one. */
  update: [key: string, edit: { name?: string; options?: { id?: string; label: string; color?: string }[]; showAsChip?: boolean; inherited?: boolean }];
  /** [PROP-17] A built-in field's "Inherited by subtasks" setting. */
  'set-inherited': [field: string, inherited: boolean];
  rename: [key: string, newKey: string];
  'preview-type': [key: string, type: string];
  'rename-confirm': [key: string, newKey: string];
  'rename-cancel': [];
  'change-type': [key: string, type: string, convert: boolean];
  delete: [key: string];
}>();

const selected = computed(() => props.properties.find((p) => p.key === props.selectedKey) ?? null);
const name = ref('');
const key = ref('');
const confirmDelete = ref(false);
/** The field being typed in: a change from elsewhere (a refresh, a synced edit) mustn't overwrite it. */
const typing = ref<'name' | 'key' | null>(null);
// Reset the drafts and the delete confirmation only when another property is selected. A refresh
// replaces the property object (after a save, or when a synced change arrives) and must not wipe them.
watch(
  () => selected.value?.id,
  () => {
    name.value = selected.value?.name ?? '';
    key.value = selected.value?.key ?? '';
    confirmDelete.value = false;
  },
  { immediate: true },
);
watch(() => selected.value?.name, (n) => {
  if (typing.value !== 'name') name.value = n ?? '';
});
watch(() => selected.value?.key, (k) => {
  if (typing.value !== 'key') key.value = k ?? '';
});

const isSelect = computed(() => selected.value?.type === 'select' || selected.value?.type === 'multi_select');
const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t;

const nameBox = ref<HTMLInputElement>();
const keyBox = ref<HTMLInputElement>();
useEnterKey(() => nameBox.value, commitName);
useEnterKey(() => keyBox.value, commitKey);
function commitName() {
  const p = selected.value;
  if (p && name.value.trim() && name.value !== p.name) emit('update', p.key, { name: name.value });
}
function commitKey() {
  const p = selected.value;
  if (props.keyConfirm && key.value !== props.keyConfirm.newKey) emit('rename-cancel'); // [PROP-24] a new key withdraws the question
  if (p && key.value !== p.key && key.value !== props.keyConfirm?.newKey) emit('rename', p.key, key.value);
}
/** [PROP-02] Sends an edited option list, unless the edit changed nothing (`property-options.ts`). */
function setOptions(edit: (opts: readonly OptionDraft[]) => OptionDraft[] | null) {
  const next = selected.value && edit(selected.value.options);
  if (selected.value && next) emit('update', selected.value.key, { options: next });
}
/** [UI-53] Option labels being typed, by option id: a re-render mustn't reset them. */
const labelDrafts = ref<Record<string, string>>({});
function onType(e: Event) {
  const p = selected.value;
  const type = (e.target as HTMLSelectElement).value;
  if (p && type !== p.type) emit('preview-type', p.key, type);
}
</script>

<template>
  <div class="settings-props">
    <SettingsList class="list" label="Properties" :selected="selectedKey">
      <!-- [PROP-19] Yours first, then the built-in fields, as in Settings → Views. -->
      <div class="section">Yours</div>
      <button
        v-for="p in properties" :key="p.id" type="button" class="item" :class="{ active: p.key === selectedKey }"
        :aria-current="p.key === selectedKey ? 'true' : undefined" @click="emit('select', p.key)"
      >
        <span>{{ p.name }}</span><span v-if="p.problem" class="error" role="img" :aria-label="RESERVED_KEY" :title="RESERVED_KEY">●</span><span class="type">{{ typeLabel(p.type).split(',')[0]?.toLowerCase() }}</span>
      </button>
      <button type="button" class="new" @click="emit('create')"><Icon name="plus" :size="16" />New property</button>
      <div class="section">Built-in</div>
      <div v-for="b in BUILTIN" :key="b.name" class="item locked" title="Built-in fields can’t be renamed, retyped or deleted">
        <span>{{ b.name }}</span>
        <span class="type">{{ b.type }}</span>
        <label v-if="b.field" class="inherit" title="Inherited by subtasks">
          <input
            type="checkbox" :checked="builtinInherited?.[b.field] ?? false" :aria-label="`${b.name} inherited by subtasks`"
            @change="emit('set-inherited', b.field, ($event.target as HTMLInputElement).checked)"
          />↳
        </label>
      </div>
    </SettingsList>

    <section v-if="selected" class="editor" aria-label="Edit property">
      <div class="eyebrow">Edit property</div>
      <div class="head">
        <h2 class="title">{{ selected.name }}</h2>
        <span v-if="usage" class="usage">Set on {{ plural(usage.tasks, 'task', 'tasks') }} · used in {{ plural(usage.views.length, 'view', 'views') }}</span>
      </div>

      <div class="fields">
        <label class="field"><span>Name</span><input v-model="name" @focus="typing = 'name'" @blur="(typing = null), commitName()" ref="nameBox" /></label>
        <label class="field">
          <span>Key in filters</span>
          <input v-model="key" class="mono" @focus="typing = 'key'" @blur="(typing = null), commitKey()" ref="keyBox" />
          <small v-if="keyError" class="error">{{ keyError }}</small>
          <span v-if="keyConfirm" class="confirm" role="alert">
            {{ keyConfirm.text }}
            <button type="button" class="primary" @click="emit('rename-confirm', keyConfirm.key, keyConfirm.newKey)">Rename anyway</button>
            <button type="button" @click="(key = selected.key), emit('rename-cancel')">Cancel</button>
          </span>
          <small v-else-if="selected.problem" class="error">{{ RESERVED_KEY }}. {{ selected.problem }}</small>
        </label>
        <label class="field">
          <span>Type</span>
          <select :value="selected.type" @change="onType">
            <option v-for="[k, l] in TYPES" :key="k" :value="k">{{ l }}</option>
          </select>
        </label>
      </div>

      <div v-if="preview" class="convert" role="alert">
        <template v-if="preview.safe">Change to {{ typeLabel(preview.type) }}? Values stay as they are.</template>
        <template v-else>
          Converting {{ plural(preview.values, 'value', 'values') }} to {{ typeLabel(preview.type) }}:
          <strong>{{ preview.failures }}</strong> can’t be converted and will be kept aside, not lost.
        </template>
        <p v-if="preview.rawSql">{{ preview.rawSql }}</p>
        <div class="convert-actions">
          <button type="button" class="primary" @click="emit('change-type', selected.key, preview.type, !preview.safe)">{{ preview.safe ? 'Change type' : 'Convert values' }}</button>
          <button type="button" @click="emit('preview-type', selected.key, selected.type)">Cancel</button>
        </div>
      </div>

      <template v-if="isSelect">
        <p class="hint">Options, highest first. Order is what makes <code>{{ selected.key }} >= {{ selected.options[1]?.label ?? '…' }}</code> work.</p>
        <ol class="options">
          <li v-for="(o, i) in selected.options" :key="o.id" class="option">
            <span class="order">
              <button type="button" :aria-label="`Move ${o.label} up`" :disabled="i === 0" @click="setOptions((list) => movedOption(list, i, -1))"><Icon name="chevron-up" :size="13" /></button>
              <button type="button" :aria-label="`Move ${o.label} down`" :disabled="i === selected.options.length - 1" @click="setOptions((list) => movedOption(list, i, 1))"><Icon name="chevron-down" :size="13" /></button>
            </span>
            <button type="button" class="dot" :class="o.color ?? 'mute'" :aria-label="`Colour of ${o.label}`" @click="setOptions((list) => recoloredOption(list, i))" />
            <input
              class="label"
              :value="labelDrafts[o.id] ?? o.label"
              :aria-label="`Option ${i + 1}`"
              @input="labelDrafts[o.id] = ($event.target as HTMLInputElement).value"
              @change="setOptions((list) => relabelledOption(list, i, ($event.target as HTMLInputElement).value))"
              @blur="delete labelDrafts[o.id]"
            />
            <span class="count">{{ plural(usage?.optionCounts[o.id] ?? 0, 'task', 'tasks') }}</span>
            <button type="button" class="remove" :aria-label="`Remove ${o.label}`" :disabled="(usage?.optionCounts[o.id] ?? 0) > 0" @click="setOptions((list) => withoutOption(list, i))"><Icon name="close" :size="14" /></button>
          </li>
        </ol>
        <button type="button" class="link" @click="setOptions(withNewOption)">+ Add option</button>
      </template>

      <label class="toggle">
        <input type="checkbox" :checked="selected.show_as_chip" @change="emit('update', selected.key, { showAsChip: ($event.target as HTMLInputElement).checked })" />
        Show as a chip by default
      </label>
      <p class="note">{{ selected.chipNote }}</p>
      <label class="toggle">
        <input type="checkbox" :checked="selected.inherited" @change="emit('update', selected.key, { inherited: ($event.target as HTMLInputElement).checked })" />
        Inherited by subtasks (a subtask without its own value takes its parent’s)
      </label>

      <div class="danger">
        <div>
          <strong>Delete property</strong>
          <p v-if="usage">Clears it from {{ plural(usage.tasks, 'task', 'tasks') }}.<template v-if="usage.views.length"> The {{ plural(usage.views.length, 'view that uses', 'views that use') }} it ({{ usage.views.join(', ') }}) will be flagged for repair.</template></p>
        </div>
        <button v-if="!confirmDelete" type="button" class="delete" @click="confirmDelete = true">Delete…</button>
        <button v-else type="button" class="delete confirm" @click="emit('delete', selected.key)">Delete {{ selected.name }}</button>
      </div>
    </section>
    <section v-else class="editor empty">Choose a property, or create one.</section>
  </div>
</template>

<style scoped>
.settings-props {
  display: flex;
  height: 100%;
  min-height: 0;
}

.list {
  width: 262px;
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 8px 16px 24px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

.section {
  padding: 18px 12px 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.item {
  display: flex;
  justify-content: space-between;
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 15px;
  align-items: center;
  cursor: pointer;
}

.item.locked {
  color: var(--mute);
  cursor: default;
}

.item.locked > span:first-child {
  flex: 1;
}

.inherit {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: 10px;
  font-size: 13px;
  color: var(--mute);
  cursor: pointer;
}

.inherit input {
  accent-color: var(--acc);
}

.item.active {
  background: var(--nav-sel);
  font-weight: 600;
}

.type {
  font-size: 12.5px;
  color: var(--mute);
  font-weight: 400;
}

.item.active .type {
  color: var(--ink);
}

.new,
.link {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 0 12px;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  cursor: pointer;
}

.editor {
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  padding: 8px 40px 32px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  overflow-y: auto;
}

.editor.empty {
  color: var(--mute);
  padding-top: 40px;
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: -12px;
}

.title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 500;
}

.usage {
  font-size: 13px;
  color: var(--mute);
}

.fields {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  color: var(--mute);
}

.field input,
.field select {
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  font-size: 15px;
}

.mono {
  font-family: var(--font-mono) !important;
}

.error {
  color: var(--red);
}

.convert {
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--acc-soft);
  font-size: 14px;
}

.convert-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.convert-actions button {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  cursor: pointer;
}

.convert-actions .primary {
  background: var(--acc);
  border-color: var(--acc);
  color: var(--pane);
}

.hint {
  margin: 0;
  font-size: 13px;
  color: var(--mute);
}

.hint code {
  font-family: var(--font-mono);
  color: var(--ink);
}

.options {
  margin: -8px 0 0;
  padding: 4px 8px;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--pane);
}

.option {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  border-bottom: 1px solid var(--line);
}

.option:last-child {
  border-bottom: 0;
}

.order {
  display: flex;
  flex-direction: column;
}

.order button,
.remove {
  display: flex;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.order button:disabled,
.remove:disabled {
  opacity: 0.35;
  cursor: default;
}

.dot {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
}

.dot.red { background: var(--red); }
.dot.star { background: var(--star); }
.dot.acc { background: var(--acc); }
.dot.ok { background: var(--ok); }
.dot.mute { background: var(--line); }

.label {
  flex: 1;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 15px;
}

.count {
  font-size: 13px;
  color: var(--mute);
}

.toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
}

/* [PROP-13] Under its checkbox, lined up with the label (the box and the gap); pulled up against the panel's 18px row gap. */
.toggle + .note {
  margin: -14px 0 0 26px;
  font-size: var(--text-note);
  line-height: 1.45;
  color: var(--mute);
}

.danger {
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--pane);
}

.danger p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--mute);
}

.delete {
  height: 36px;
  padding: 0 16px;
  border: 1px solid var(--red);
  border-radius: var(--radius-control);
  background: none;
  color: var(--red);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.delete.confirm {
  background: var(--red);
  color: var(--pane);
}
</style>
