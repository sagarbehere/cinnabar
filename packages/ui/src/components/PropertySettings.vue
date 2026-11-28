<script setup lang="ts">
// Settings → Properties (mock: paper-properties). Built-in fields are listed and open in the panel, locked ([PROP-04], ADR 206).
import { takeCheckboxTap } from '../logic/checkbox-tap';
import { computed, ref } from 'vue';
import {
  CHIP_TEXT,
  FLAGGED_KEY_TEXT,
  INHERITED_TEXT,
  plural,
  SET_WITH_P_TEXT,
  type CodeSentence,
  type CommandArgs,
} from '@cinnabar/core';
import { PROPERTY_TYPES, typeLabel, type PropId, type PropertyType, type SettingsField } from '@cinnabar/filter';
import { builtinPropertyRows } from '../logic/fields';
import { useDraft } from '../logic/draft';
import { useCommand } from '../logic/key-hints';
import { useEnterKey } from '../logic/keymap';
import { relabelledOption, withNewOption, type OptionDraft } from '../logic/property-options';
import CommandButton from './CommandButton.vue';
import CodeText from './CodeText.vue';
import BuiltinFieldPanel from './BuiltinFieldPanel.vue';
import ConfirmButton from './ConfirmButton.vue';
import Icon from './Icon.vue';
import PropertyOptions from './PropertyOptions.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsItem from './SettingsItem.vue';
import SettingsList from './SettingsList.vue';
import SettingsPanel from './SettingsPanel.vue';
import Switch from './Switch.vue';
import type { EditableProperty, PropertyUsageInfo, TypePreview } from '../logic/screens';

// [PROP-04] Key, type and deletion are locked; [PROP-17] [PROP-13] its two settings are on its panel (ADR 206).
const BUILTIN = builtinPropertyRows();
/** [PROP-25] The type menu: every property type by its one name (Q52). */
const TYPES = PROPERTY_TYPES.map((t) => [t, typeLabel(t)] as const);

const props = defineProps<{
  properties: EditableProperty[];
  /** The selected property's id (ADR 125: the panel names properties by id). */
  selectedId: PropId | null;
  /** ADR 206: the selected built-in field, by its catalogue name (never with a property selected). */
  selectedBuiltin?: SettingsField | null | undefined;
  /** [PROP-13] Each built-in field's chip sentence, by its chip field. */
  builtinChipNotes?: Readonly<Record<string, string>> | undefined;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  /** A message to show next to the key field (e.g. a rename that was refused). */
  keyError?: string | null;
  /** [PROP-24] The rename asks first: views still use the new key. */
  keyConfirm?: { id: PropId; newKey: string; text: CodeSentence } | null;
  /** [PROP-17] Which built-in fields are inherited by subtasks. */
  builtinInherited?: Readonly<Record<string, boolean>> | undefined;
  /** [PROP-13] ADR 190: which built-in fields are default chips. */
  builtinChips?: Readonly<Record<string, boolean>> | undefined;
}>();
const emit = defineEmits<{
  select: [id: PropId];
  'select-builtin': [field: SettingsField];
  rename: [id: PropId, newKey: string];
  'preview-type': [id: PropId, type: PropertyType];
  'rename-confirm': [id: PropId, newKey: string];
  'rename-cancel': [];
}>();
// ADR 164: the panel's changes run their commands, by the property's id (ADR 125); a rename keeps its store action, which puts its error under the key.
const { run } = useCommand();
/** Options without an id are new; core assigns one. */
const update = (id: PropId, edit: CommandArgs['property.update']['edit']) =>
  run('property.update', { args: { id, edit } });

// arch-exception(property-lookup): Settings' display rows (`EditableProperty`, with usage and problems), not the schema's definitions (R-136)
const selected = computed(() => props.properties.find((p) => p.id === props.selectedId) ?? null);
const builtin = computed(() => BUILTIN.find((b) => b.id === props.selectedBuiltin) ?? null);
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
        <span>{{ p.name }}</span
        ><span v-if="p.problem" class="error" role="img" :aria-label="FLAGGED_KEY_TEXT" :title="FLAGGED_KEY_TEXT"
          >●</span
        ><span class="type">{{ typeLabel(p.type, 'hint') }}</span>
      </SettingsItem>
      <CommandButton command="property.create" class="new text-button action-link" :args="{ type: 'text' }"
        ><Icon name="plus" size="s" />New property</CommandButton
      >
      <div class="section section-label">Built-in</div>
      <!-- ADR 206: a built-in row opens its panel; its name and type there say why they can't change -->
      <SettingsItem
        v-for="b in BUILTIN"
        :key="b.id"
        :active="b.id === selectedBuiltin"
        @click="emit('select-builtin', b.id)"
      >
        <span>{{ b.name }}</span
        ><span class="type">{{ b.typeText }}</span>
      </SettingsItem>
    </SettingsList>

    <SettingsPanel v-if="selected" label="Edit property" eyebrow="Edit property">
      <div class="head">
        <h2 class="title panel-title">{{ selected.name }}</h2>
        <span v-if="usage" class="usage"
          >Set on {{ plural(usage.tasks, 'task', 'tasks') }} · used in
          {{ plural(usage.views.length, 'view', 'views') }}</span
        >
      </div>

      <div class="fields">
        <label class="field"
          ><span>Name</span
          ><input v-model="name.text.value" class="form-control" @focus="name.start()" @blur="name.end()" ref="nameBox"
        /></label>
        <label class="field">
          <span>Key in filters</span>
          <input
            v-model="key.text.value"
            class="mono form-control"
            @focus="key.start()"
            @blur="key.end()"
            ref="keyBox"
          />
          <small v-if="keyError" class="error">{{ keyError }}</small>
          <span v-if="keyConfirm" class="confirm" role="alert">
            <CodeText :sentence="keyConfirm.text" />
            <button
              type="button"
              class="button button-small button-primary"
              @click="emit('rename-confirm', keyConfirm.id, keyConfirm.newKey)"
            >
              Rename anyway</button
            ><button type="button" class="button button-small" @click="(key.reset(), emit('rename-cancel'))">
              Cancel
            </button>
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
        <p v-if="preview.rawSql"><CodeText :sentence="preview.rawSql" /></p>
        <p v-if="preview.grouped"><CodeText :sentence="preview.grouped" /></p>
        <div class="convert-actions">
          <button
            type="button"
            class="button button-small button-primary"
            @click="
              run('property.changeType', { args: { id: selected.id, type: preview.type, convert: !preview.safe } })
            "
          >
            {{ preview.safe ? 'Change type' : 'Convert values' }}
          </button>
          <button type="button" class="button button-small" @click="emit('preview-type', selected.id, selected.type)">
            Cancel
          </button>
        </div>
      </div>

      <small v-if="selected.unreadable" class="error">{{ selected.unreadable }}</small>
      <template v-if="isSelect">
        <p class="hint">
          Options, highest first. Order is what makes
          <code>{{ selected.key }} >= {{ selected.options[1]?.label ?? '…' }}</code> work.
        </p>
        <PropertyOptions
          :property="selected.id"
          :options="selected.options"
          :counts="usage?.optionCounts"
          @edit="setOptions"
          @relabel="relabel"
        />
        <button type="button" class="link text-button action-link" @click="setOptions(withNewOption)">
          + Add option
        </button>
      </template>

      <label class="toggle">
        <input
          type="checkbox"
          :checked="selected.show_as_chip"
          @change="
            update(selected.id, {
              showAsChip: takeCheckboxTap($event.target as HTMLInputElement, selected.show_as_chip),
            })
          "
        />
        {{ CHIP_TEXT }}
      </label>
      <p class="note">{{ selected.chipNote }}</p>
      <label class="toggle">
        <input
          type="checkbox"
          :checked="selected.inherited"
          @change="
            update(selected.id, { inherited: takeCheckboxTap($event.target as HTMLInputElement, selected.inherited) })
          "
        />
        {{ INHERITED_TEXT }} (a subtask without its own value takes its parent’s)
      </label>
      <label v-if="!selected.problem" class="toggle">
        <Switch
          :checked="selected.setWithP"
          :label="`Set ${selected.name} with P`"
          @change="run('property.setP', { args: { id: selected.id, on: $event } })"
        />
        <span>{{ SET_WITH_P_TEXT }}</span>
      </label>

      <SettingsBox class="foot" title="Delete property">
        <p v-if="usage">
          Clears it from {{ plural(usage.tasks, 'task', 'tasks') }}.<template v-if="usage.views.length">
            The {{ plural(usage.views.length, 'view that uses', 'views that use') }} it ({{ usage.views.join(', ') }})
            will be flagged for repair.</template
          >
        </p>
        <template #action
          ><ConfirmButton
            command="property.delete"
            label="Delete…"
            :armed-label="`Delete ${selected.name}`"
            :subject="selected.id"
            :args="{ id: selected.id }"
        /></template>
      </SettingsBox>
    </SettingsPanel>
    <BuiltinFieldPanel
      v-else-if="builtin"
      :field="builtin"
      :inherited="!!builtin.field && (builtinInherited?.[builtin.field] ?? false)"
      :chip="!!builtin.chip && (builtinChips?.[builtin.chip] ?? false)"
      :chip-note="(builtin.chip && builtinChipNotes?.[builtin.chip]) ?? ''"
    />
    <SettingsPanel v-else class="empty">Choose a property, or create one.</SettingsPanel>
  </div>
</template>

<style scoped>
.settings-props .empty {
  color: var(--mute);
  padding-top: var(--space-10);
}

.settings-props .item {
  gap: 0; /* the name and its type, the type at the right */
}

.settings-props {
  container: props / inline-size;
  display: flex;
  height: 100%;
  min-height: 0;
}

.type {
  /* [UI-118] the name's second voice, giving way with an ellipsis when the two don't fit */
  overflow: hidden;
  min-width: 0;
  font-size: var(--text-hint);
  color: var(--mute);
  font-weight: var(--weight-regular);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item.active .type {
  color: var(--ink);
}

.new,
.link {
  margin-top: var(--space-3);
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
  /* W3: a field never wider than its column (a type's longest option) */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font-size: var(--text-note);
  color: var(--mute);
}

.field input,
.field select {
  padding: 0 var(--space-3);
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
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--acc-soft);
  font-size: var(--text-ui);
}

.convert-actions {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-3);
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

/* [UI-87] Narrow, as on the phone: the usage under the title; the name, the key and the type one under another */
@container props (width < 560px) {
  .head {
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
  }

  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
}

.foot {
  margin-top: auto; /* at the panel's foot, as Views' and Tags' boxes */
}
</style>
