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
/** [PROP-04] Why a built-in row is locked: its tooltip, and with what its ↳ means, the text under "Built-in" ([UI-86]). */
const LOCKED_TEXT = 'Built-in fields can’t be renamed, retyped or deleted';
/** [PROP-17] What a ticked ↳ means: the built-in row's tooltip, the note under "Built-in" and a property's label (R-302). */
const INHERITED_TEXT = 'Inherited by subtasks';
/** [PROP-13] ADR 190: what a ticked chip box on a built-in row means. */
const CHIP_TEXT = 'Show as a chip by default';
const BUILTIN_NOTE = `${LOCKED_TEXT}. A ticked ↳: ${INHERITED_TEXT.toLowerCase()}. A ticked chip: shown as a chip in every view that uses the default chips.`;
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
  /** [PROP-13] ADR 190: which built-in fields are default chips. */
  builtinChips?: Readonly<Record<string, boolean>> | undefined;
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

// arch-exception(property-lookup): Settings' display rows (`EditableProperty`, with usage and problems), not the schema's definitions (R-136)
const selected = computed(() => props.properties.find((p) => p.id === props.selectedId) ?? null);
// arch-exception(property-lookup): the same display rows, by the id a row emits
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
      <CommandButton command="property.create" class="new text-button action-link" :args="{ type: 'text' }"><Icon name="plus" :size="16" />New property</CommandButton>
      <div class="section section-label">Built-in</div>
      <p class="section-note">{{ BUILTIN_NOTE }}</p><!-- [UI-86] the rows' tooltips, as text a touch reaches -->
      <SettingsItem v-for="b in BUILTIN" :key="b.name" locked :title="LOCKED_TEXT">
        <span>{{ b.name }}</span>
        <span class="type">{{ b.typeText }}</span>
        <label v-if="b.field" class="inherit" :title="INHERITED_TEXT">
          <input
            type="checkbox" :checked="builtinInherited?.[b.field] ?? false" :aria-label="`${b.name} ${INHERITED_TEXT.toLowerCase()}`"
            @change="run('settings.setInherited', { args: { field: b.field, inherited: ($event.target as HTMLInputElement).checked } })"
          />↳
        </label>
        <label v-if="b.chip" class="inherit" :title="CHIP_TEXT">
          <input
            type="checkbox" :checked="builtinChips?.[b.chip] ?? false" :aria-label="`${b.name}: ${CHIP_TEXT.toLowerCase()}`"
            @change="run('settings.setBuiltinChip', { args: { field: b.chip, chip: ($event.target as HTMLInputElement).checked } })"
          />chip
        </label>
      </SettingsItem>
    </SettingsList>

    <SettingsPanel v-if="selected" label="Edit property" eyebrow="Edit property">
      <div class="head">
        <h2 class="title panel-title">{{ selected.name }}</h2>
        <span v-if="usage" class="usage">Set on {{ plural(usage.tasks, 'task', 'tasks') }} · used in {{ plural(usage.views.length, 'view', 'views') }}</span>
      </div>

      <div class="fields">
        <label class="field"><span>Name</span><input v-model="name.text.value" class="form-control" @focus="name.start()" @blur="name.end()" ref="nameBox" /></label>
        <label class="field">
          <span>Key in filters</span>
          <input v-model="key.text.value" class="mono form-control" @focus="key.start()" @blur="key.end()" ref="keyBox" />
          <small v-if="keyError" class="error">{{ keyError }}</small>
          <span v-if="keyConfirm" class="confirm" role="alert">
            {{ keyConfirm.text }}
            <button type="button" class="button button-small button-primary" @click="emit('rename-confirm', keyConfirm.id, keyConfirm.newKey)">Rename anyway</button>
            <button type="button" class="button button-small" @click="key.reset(), emit('rename-cancel')">Cancel</button>
          </span>
          <small v-else-if="selected.problem" class="error">{{ FLAGGED_KEY_TEXT }}. {{ selected.problem }}</small>
        </label>
        <label class="field">
          <span>Type</span>
          <select class="form-control" :value="selected.type" @change="onType">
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
          <button type="button" class="button button-small button-primary" @click="run('property.changeType', { args: { id: selected.id, type: preview.type, convert: !preview.safe } })">{{ preview.safe ? 'Change type' : 'Convert values' }}</button>
          <button type="button" class="button button-small" @click="emit('preview-type', selected.id, selected.type)">Cancel</button>
        </div>
      </div>

      <small v-if="selected.unreadable" class="error">{{ selected.unreadable }}</small>
      <template v-if="isSelect">
        <p class="hint">Options, highest first. Order is what makes <code>{{ selected.key }} >= {{ selected.options[1]?.label ?? '…' }}</code> work.</p>
        <ol class="options">
          <li v-for="(o, i) in selected.options" :key="o.id" class="option">
            <span class="order">
              <button type="button" class="bare-button press-box" :aria-label="`Move ${o.label} up`" :disabled="i === 0" @click="setOptions((list) => movedOption(list, i, -1))"><Icon name="chevron-up" :size="13" /></button>
              <button type="button" class="bare-button press-box" :aria-label="`Move ${o.label} down`" :disabled="i === selected.options.length - 1" @click="setOptions((list) => movedOption(list, i, 1))"><Icon name="chevron-down" :size="13" /></button>
            </span>
            <button type="button" class="dot press-box" :class="optionColor(o.color)" :aria-label="`Colour of ${o.label}`" @click="setOptions((list) => recoloredOption(list, i))" />
            <OptionLabelField :label="o.label" :property="selected.id" :option="o.id" :place="i + 1" @relabel="relabel" />
            <span class="count">{{ plural(usage?.optionCounts[o.id] ?? 0, 'task', 'tasks') }}</span>
            <button type="button" class="remove bare-button press-box" :aria-label="`Remove ${o.label}`" :disabled="(usage?.optionCounts[o.id] ?? 0) > 0" @click="setOptions((list) => withoutOption(list, i))"><Icon name="close" :size="14" /></button>
          </li>
        </ol>
        <button type="button" class="link text-button action-link" @click="setOptions(withNewOption)">+ Add option</button>
      </template>

      <label class="toggle">
        <input type="checkbox" :checked="selected.show_as_chip" @change="update(selected.id, { showAsChip: ($event.target as HTMLInputElement).checked })" />
        Show as a chip by default
      </label>
      <p class="note">{{ selected.chipNote }}</p>
      <label class="toggle">
        <input type="checkbox" :checked="selected.inherited" @change="update(selected.id, { inherited: ($event.target as HTMLInputElement).checked })" />
        {{ INHERITED_TEXT }} (a subtask without its own value takes its parent’s)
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
.section-note {
  margin: 0 12px 6px;
  font-size: var(--text-note);
  color: var(--mute);
}

.settings-props .empty {
  color: var(--mute);
  padding-top: 40px;
}

.settings-props .item {
  gap: 0; /* the type and the inherit box sit together at the right, as before the shared list */
}

.settings-props {
  container: props / inline-size;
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
  align-self: stretch; /* [UI-32] its press: the row's height, and under a finger a finger's width */
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: var(--press-min);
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
  margin-top: 12px;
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
  grid-template-columns: repeat(3, minmax(0, 1fr)); /* W3: a field never wider than its column (a type's longest option) */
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
  --field-h: 40px;

  padding: 0 12px;
  background: var(--pane);
  font-size: var(--text-field);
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
  container: options / inline-size;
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
  height: var(--option-row-h);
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
  padding: 0; /* [UI-32] a finger's press under one: `.press-box` */
}

.order button:disabled,
.remove:disabled {
  opacity: 0.35;
  cursor: default;
}

.dot {
  display: flex; /* [UI-32] a finger's press under one, the dot in its middle: `.press-box` */
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.dot::after {
  content: '';
  width: var(--swatch);
  height: var(--swatch);
  border-radius: 50%;
  background: var(--dot);
}

.dot.red { --dot: var(--red); }
.dot.star { --dot: var(--star); }
.dot.acc { --dot: var(--acc); }
.dot.ok { --dot: var(--ok); }
.dot.mute { --dot: var(--line); }

/* [UI-87] [UI-32] Narrow, as on the phone: an option's label and count on one line, its colour, order and Remove under
   them, each a finger's size there (D74) */
@container options (width < 480px) {
  .option {
    display: grid;
    grid-template-areas: 'label label label count' 'dot order . remove';
    grid-template-columns: auto auto 1fr auto;
    align-items: center;
    gap: 2px 10px;
    height: auto;
    padding: 6px 0;
  }

  .option > .label {
    grid-area: label;
  }

  .option > .count {
    grid-area: count;
  }

  .option > .dot {
    grid-area: dot;
  }

  .option > .remove {
    grid-area: remove;
  }

  .order {
    grid-area: order;
    flex-direction: row;
  }
}

/* [UI-87] Narrow, as on the phone: the usage under the title; the name, the key and the type one under another */
@container props (width < 560px) {
  .head {
    flex-wrap: wrap;
    gap: 4px 12px;
  }

  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
}

.count {
  font-size: var(--text-note);
  color: var(--mute);
}

.toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--press-min); /* [UI-32] its line is its press under a finger */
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
</style>
