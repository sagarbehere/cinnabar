<script setup lang="ts">
// [PROP-04] ADR 206: a built-in field in Settings → Properties' panel: its name and type as text, with why they can't
// change; its two settings as the boxes a property has ([PROP-17], [PROP-13]); and how filters and quick entry write it.
import { takeCheckboxTap } from '../logic/checkbox-tap';
import { CHIP_TEXT, INHERITED_TEXT } from '@cinnabar/core';
import { LOCKED_TEXT, type BuiltinPropertyRow } from '../logic/fields';
import { useCommand } from '../logic/key-hints';
import SettingsPanel from './SettingsPanel.vue';

defineProps<{
  field: BuiltinPropertyRow;
  /** [PROP-17] Whether subtasks inherit it, where they can. */
  inherited: boolean;
  /** [PROP-13] Whether it is a default chip, where it can be one. */
  chip: boolean;
  /** [PROP-13] The sentence under its chip box, as a property's (`chipDefaultNote`). */
  chipNote: string;
}>();
const { run } = useCommand();
</script>

<template>
  <SettingsPanel label="Built-in field" eyebrow="Built-in field">
    <div class="head">
      <h2 class="title panel-title">{{ field.name }}</h2>
      <span class="lock" :title="LOCKED_TEXT">Built in</span>
    </div>

    <dl class="facts">
      <dt>Name</dt>
      <dd>{{ field.name }} <span class="why">can’t be renamed</span></dd>
      <dt>Type</dt>
      <dd>{{ field.typeText }} <span class="why">can’t be changed</span></dd>
      <dt>In filters</dt>
      <dd>
        <code>{{ field.key }}</code>
      </dd>
      <template v-if="field.marker"
        ><dt>In quick entry</dt>
        <dd>
          <code>{{ field.marker }}</code>
        </dd></template
      >
    </dl>

    <template v-if="field.chip">
      <label class="toggle">
        <input
          type="checkbox"
          :checked="chip"
          :aria-label="`${field.name}: ${CHIP_TEXT.toLowerCase()}`"
          @change="
            run('settings.setBuiltinChip', {
              args: { field: field.chip, chip: takeCheckboxTap($event.target as HTMLInputElement, chip) },
            })
          "
        />
        {{ CHIP_TEXT }}
      </label>
      <p class="note">{{ chipNote }}</p>
    </template>
    <label v-if="field.field" class="toggle">
      <input
        type="checkbox"
        :checked="inherited"
        :aria-label="`${field.name} ${INHERITED_TEXT.toLowerCase()}`"
        @change="
          run('settings.setInherited', {
            args: { field: field.field, inherited: takeCheckboxTap($event.target as HTMLInputElement, inherited) },
          })
        "
      />
      {{ INHERITED_TEXT }} (a subtask without its own value takes its parent’s)
    </label>
  </SettingsPanel>
</template>

<style scoped>
.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: -12px;
}

.head .title {
  margin: 0;
}

.lock {
  font-size: var(--text-note);
  color: var(--mute);
}

/* [PROP-04] What can't change, as text: a label above each value, not a field that looks editable */
.facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-3) var(--space-6);
  margin: 0;
  font-size: var(--text-ui);
}

.facts dt {
  color: var(--mute);
}

.facts dd {
  margin: 0;
}

.why {
  margin-left: var(--space-2);
  font-size: var(--text-note);
  color: var(--mute);
}

.facts code {
  font-family: var(--font-mono);
}
</style>
