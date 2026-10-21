<script setup lang="ts">
// Settings → Properties (mock: paper-properties). Built-in fields are listed but locked ([PROP-04]).
import { computed, ref } from 'vue';
import { FLAGGED_KEY_TEXT, plural, type CommandArgs } from '@cinnabar/core';
import { optionColor, PROPERTY_TYPES, typeLabel, type PropId, type PropertyType } from '@cinnabar/filter';
import { builtinPropertyRows } from '../logic/fields';
import { useDraft } from '../logic/draft';
import { useCommand } from '../logic/key-hints';
import { useEnterKey } from '../logic/keymap';
import { movedOption, recoloredOption, relabelledOption, withNewOption, withoutOption, type OptionDraft } from '../logic/property-options';
import CommandButton from './CommandButton.vue';
import ConfirmButton from './ConfirmButton.vue';
import Icon from './Icon.vue';
import OptionLabelField from './OptionLabelField.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsItem from './SettingsItem.vue';
import SettingsList from './SettingsList.vue';
import SettingsPanel from './SettingsPanel.vue';
import Switch from './Switch.vue';
import type { EditableProperty, PropertyUsageInfo, TypePreview } from '../logic/screens';


// [PROP-04] Key, type and deletion are locked; [PROP-17] inheritance is the user's choice where it means something.
const BUILTIN = builtinPropertyRows();
/** [PROP-25] The type menu: every property type by its one name (Q52). */
const TYPES = PROPERTY_TYPES.map((t) => [t, typeLabel(t)] as const);

const props = defineProps<{
  properties: EditableProperty[];
  /** The selected property's id (ADR 125: the panel names properties by id). */
  selectedId: PropId | null;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  /** A message to show next to the key field (e.g. a rename that was refused). */
  keyError?: string | null;
  /** [PROP-24] The rename asks first: views still use the new key. */
  keyConfirm?: { id: PropId; newKey: string; text: string } | null;
  /** [PROP-17] Which built-in fields are inherited by subtasks. */
  builtinInherited?: Readonly<Record<string, boolean>> | undefined;
}>();
const emit = defineEmits<{
  select: [id: PropId];
  rename: [id: PropId, newKey: string];
  'preview-type': [id: PropId, type: PropertyType];
  'rename-confirm': [id: PropId, newKey: string];
  'rename-cancel': [];
}>();
// ADR 164: the panel's changes run their commands, by the property's id (ADR 125); a rename keeps its store action, which puts its error under the key.
const { run } = useCommand();
/** Options without an id are new; core assigns one. */
const update = (id: PropId, edit: CommandArgs['property.update']['edit']) => run('property.update', { args: { id, edit } });

const selected = computed(() => props.properties.find((p) => p.id === props.selectedId) ?? null);
const byId = (id: PropId | undefined) => props.properties.find((p) => p.id === id);
/**
 * [UI-53] The name and key being typed: a refresh or a synced edit doesn't overwrite them, and what was typed is
 * saved to the property it was typed for, also when another is selected meanwhile (`useDraft`, R-79; ADR 125).
 */
const name = useDraft({
  source: () => selected.value?.name ?? '',
  key: () => selected.value?.id,
  save: (text, id) => {
    const p = byId(id);
    if (p && text.trim() && text !== p.name) update(p.id, { name: text });
  },
});
const key = useDraft({
  source: () => selected.value?.key ?? '',
  key: () => selected.value?.id,
  save: (text, id) => {
    const p = byId(id);
    if (props.keyConfirm && text !== props.keyConfirm.newKey) emit('rename-cancel'); // [PROP-24] a new key withdraws the question
    if (p && text !== p.key && text !== props.keyConfirm?.newKey) emit('rename', p.id, text);
  },
});

const isSelect = computed(() => selected.value?.type === 'select' || selected.value?.type === 'multi_select');

const nameBox = ref<HTMLInputElement>();
const keyBox = ref<HTMLInputElement>();
useEnterKey(() => nameBox.value, name.save);
useEnterKey(() => keyBox.value, key.save);
/** [PROP-02] Sends an edited option list, unless the edit changed nothing (`property-options.ts`). */
function setOptions(edit: (opts: readonly OptionDraft[]) => OptionDraft[] | null) {
  const next = selected.value && edit(selected.value.options);
  if (selected.value && next) update(selected.value.id, { options: next });
}
/** [PROP-02] A label typed for an option: on the property and option it was typed for, by their ids. */
function relabel(propertyId: PropId, optionId: string, label: string) {
  const p = byId(propertyId);
  const next = p && relabelledOption(p.options, optionId, label);
  if (p && next) update(p.id, { options: next });
}
function onType(e: Event) {
  const p = selected.value;
  const value = (e.target as HTMLSelectElement).value;
  const type = PROPERTY_TYPES.find((t) => t === value); // the menu offers only these
  if (p && type && type !== p.type) emit('preview-type', p.id, type);
}
</script>

<template>
  <div class="settings-props">
    <SettingsList label="Properties" :selected="selectedId">
      <!-- [PROP-19] Yours first, then the built-in fields, as in Settings → Views. -->
      <div class="section section-label">Yours</div>
      <SettingsItem v-for="p in properties" :key="p.id" :active="p.id === selectedId" @click="emit('select', p.id)">
        <span>{{ p.name }}</span><span v-if="p.problem" class="error" role="img" :aria-label="FLAGGED_KEY_TEXT" :title="FLAGGED_KEY_TEXT">●</span><span class="type">{{ typeLabel(p.type, 'hint') }}</span>
      </SettingsItem>
      <CommandButton command="property.create" label="New property" class="new" :args="{ type: 'text' }"><Icon name="plus" :size="16" />New property</CommandButton>
      <div class="section section-label">Built-in</div>
      <SettingsItem v-for="b in BUILTIN" :key="b.name" locked title="Built-in fields can’t be renamed, retyped or deleted">
        <span>{{ b.name }}</span>
        <span class="type">{{ b.typeText }}</span>
        <label v-if="b.field" class="inherit" title="Inherited by subtasks">
          <input
            type="checkbox" :checked="builtinInherited?.[b.field] ?? false" :aria-label="`${b.name} inherited by subtasks`"
            @change="run('settings.setInherited', { args: { field: b.field, inherited: ($event.target as HTMLInputElement).checked } })"
          />↳
        </label>
      </SettingsItem>
    </SettingsList>

    <SettingsPanel v-if="selected" label="Edit property" eyebrow="Edit property">
      <div class="head">
        <h2 class="title panel-title">{{ selected.name }}</h2>
        <span v-if="usage" class="usage">Set on {{ plural(usage.tasks, 'task', 'tasks') }} · used in {{ plural(usage.views.length, 'view', 'views') }}</span>
      </div>

      <div class="fields">
        <label class="field"><span>Name</span><input v-model="name.text.value" @focus="name.start()" @blur="name.end()" ref="nameBox" /></label>
        <label class="field">
          <span>Key in filters</span>
          <input v-model="key.text.value" class="mono" @focus="key.start()" @blur="key.end()" ref="keyBox" />
          <small v-if="keyError" class="error">{{ keyError }}</small>
          <span v-if="keyConfirm" class="confirm" role="alert">
            {{ keyConfirm.text }}
            <button type="button" class="button-primary" @click="emit('rename-confirm', keyConfirm.id, keyConfirm.newKey)">Rename anyway</button>
            <button type="button" @click="key.reset(), emit('rename-cancel')">Cancel</button>
          </span>
          <small v-else-if="selected.problem" class="error">{{ FLAGGED_KEY_TEXT }}. {{ selected.problem }}</small>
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
          <button type="button" class="button-primary" @click="run('property.changeType', { args: { id: selected.id, type: preview.type, convert: !preview.safe } })">{{ preview.safe ? 'Change type' : 'Convert values' }}</button>
          <button type="button" @click="emit('preview-type', selected.id, selected.type)">Cancel</button>
        </div>
      </div>

      <small v-if="selected.unreadable" class="error">{{ selected.unreadable }}</small>
      <template v-if="isSelect">
        <p class="hint">Options, highest first. Order is what makes <code>{{ selected.key }} >= {{ selected.options[1]?.label ?? '…' }}</code> work.</p>
        <ol class="options">
          <li v-for="(o, i) in selected.options" :key="o.id" class="option">
            <span class="order">
              <button type="button" class="bare-button" :aria-label="`Move ${o.label} up`" :disabled="i === 0" @click="setOptions((list) => movedOption(list, i, -1))"><Icon name="chevron-up" :size="13" /></button>
              <button type="button" class="bare-button" :aria-label="`Move ${o.label} down`" :disabled="i === selected.options.length - 1" @click="setOptions((list) => movedOption(list, i, 1))"><Icon name="chevron-down" :size="13" /></button>
            </span>
            <button type="button" class="dot" :class="optionColor(o.color)" :aria-label="`Colour of ${o.label}`" @click="setOptions((list) => recoloredOption(list, i))" />
            <OptionLabelField :label="o.label" :property="selected.id" :option="o.id" :place="i + 1" @relabel="relabel" />
            <span class="count">{{ plural(usage?.optionCounts[o.id] ?? 0, 'task', 'tasks') }}</span>
            <button type="button" class="remove bare-button" :aria-label="`Remove ${o.label}`" :disabled="(usage?.optionCounts[o.id] ?? 0) > 0" @click="setOptions((list) => withoutOption(list, i))"><Icon name="close" :size="14" /></button>
          </li>
        </ol>
        <button type="button" class="link" @click="setOptions(withNewOption)">+ Add option</button>
      </template>

      <label class="toggle">
        <input type="checkbox" :checked="selected.show_as_chip" @change="update(selected.id, { showAsChip: ($event.target as HTMLInputElement).checked })" />
        Show as a chip by default
      </label>
      <p class="note">{{ selected.chipNote }}</p>
      <label class="toggle">
        <input type="checkbox" :checked="selected.inherited" @change="update(selected.id, { inherited: ($event.target as HTMLInputElement).checked })" />
        Inherited by subtasks (a subtask without its own value takes its parent’s)
      </label>
      <label v-if="!selected.problem" class="toggle">
        <Switch :checked="selected.setWithP" :label="`Set ${selected.name} with P`" @change="run('property.setP', { args: { id: selected.id, on: $event } })" />
        <span>Set with P</span>
      </label>

      <SettingsBox class="foot" title="Delete property">
        <p v-if="usage">Clears it from {{ plural(usage.tasks, 'task', 'tasks') }}.<template v-if="usage.views.length"> The {{ plural(usage.views.length, 'view that uses', 'views that use') }} it ({{ usage.views.join(', ') }}) will be flagged for repair.</template></p>
        <template #action><ConfirmButton command="property.delete" label="Delete…" :armed-label="`Delete ${selected.name}`" :subject="selected.id" :args="{ id: selected.id }" /></template>
      </SettingsBox>
    </SettingsPanel>
    <SettingsPanel v-else class="empty">Choose a property, or create one.</SettingsPanel>
  </div>
</template>

<style scoped>
.settings-props .empty {
  color: var(--mute);
  padding-top: 40px;
}

.settings-props .item {
  gap: 0; /* the type and the inherit box sit together at the right, as before the shared list */
}

.settings-props {
  display: flex;
  height: 100%;
  min-height: 0;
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
  font-size: var(--text-note);
  color: var(--mute);
  cursor: pointer;
}

.inherit input {
  accent-color: var(--acc);
}

.type {
  font-size: var(--text-hint);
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

.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: -12px;
}

.head .title {
  margin: 0; /* the row it shares with the usage carries the panel title's pull-up */
}

.usage {
  font-size: var(--text-note);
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
  font-size: var(--text-note);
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
  font-size: var(--text-body);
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
  font-size: var(--text-ui);
}

.convert-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.convert-actions button {
  height: 30px;
  padding: 0 12px;
  border-width: 1px;
  border-style: solid; /* no shorthand: its colour would outrank .button-primary's */
  border-radius: var(--radius-control);
  cursor: pointer; /* the reset gives a button the page's font: a `font` shorthand here would undo .button-primary's weight */
}

.hint {
  margin: 0;
  font-size: var(--text-note);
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
  border-radius: var(--radius-box);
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
  padding: 0;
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

.count {
  font-size: var(--text-note);
  color: var(--mute);
}

.toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--text-ui);
}

/* [PROP-13] Under its checkbox, lined up with the label (the box and the gap); pulled up against the panel's 18px row gap. */
.toggle + .note {
  margin: -14px 0 0 26px;
  font-size: var(--text-note);
  line-height: 1.45;
  color: var(--mute);
}

.foot {
  margin-top: auto; /* at the panel's foot, as Views' and Tags' boxes */
}

/* The plain ones; the default is the shared .button-primary, which a scoped rule would outrank (last of
   the button rules, for no-descending-specificity). */
.convert-actions button:not(.button-primary) {
  border-color: var(--line);
  background: var(--pane);
  color: var(--ink);
}
</style>
