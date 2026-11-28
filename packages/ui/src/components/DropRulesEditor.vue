<script setup lang="ts">
// [DROP-08] [UI-21] The view editor's drop and add rules (R-158, split from ViewEditor.vue): the rules the filter
// implies, the view's own, and the check of them the app computed. It edits the editor's session, as ChipChooser does.
import { ruleActionLabel, ruleActions, ruleFields, type DropAction } from '@cinnabar/core';
import type { SchemaContext } from '@cinnabar/filter';
import { computed } from 'vue';
import { fieldLabel } from '../logic/editor';
import type { RuleCheck, ViewEditorSession } from '../logic/view-editor';
import Icon from './Icon.vue';
import ValueBox from './ValueBox.vue';

const props = defineProps<{
  session: ViewEditorSession;
  ctx: SchemaContext;
  tags: readonly string[];
  check: RuleCheck | null;
}>();
const e = props.session;
const s = e.state;
const { ruleError } = e;

const selected = (ev: Event) => (ev.target as HTMLSelectElement).value;
const RULE_FIELDS = computed(() => ruleFields(props.ctx));
const ruleLabel = (field: string) =>
  RULE_FIELDS.value.find((f) => f.name === field)?.label ?? fieldLabel(props.ctx, field);
</script>

<template>
  <section class="rules" aria-label="Drop rules">
    <div class="label section-label">When a task is added or dropped here</div>
    <template v-if="check">
      <div v-for="(r, i) in check.inferred ?? []" :key="`i${i}`" class="rule">
        <span class="form-control static">{{ ruleLabel(r.field) }}</span>
        <span class="form-control static">{{ ruleActionLabel(r.action) }}</span>
        <span v-if="r.value" class="form-control static" :title="r.value">{{ r.value }}</span>
        <span class="tag">inferred</span>
      </div>
    </template>
    <div v-for="(r, i) in s.rules" :key="`r${i}`" class="rule">
      <select
        :value="r.field"
        class="form-control"
        aria-label="Rule field"
        @change="e.setRuleField(r, selected($event))"
      >
        <option v-for="f in RULE_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
      </select>
      <select
        :value="r.action"
        class="form-control"
        aria-label="Rule action"
        @change="e.setRuleAction(r, selected($event) as DropAction)"
      >
        <option v-for="a in ruleActions(e.ruleType(r.field))" :key="a" :value="a">{{ ruleActionLabel(a) }}</option>
      </select>
      <ValueBox
        v-if="r.action !== 'clear'"
        :model-value="r.value"
        :box="{ field: r.field, list: false, rule: true }"
        :schema="ctx"
        :tags="tags"
        label="Rule value"
        placeholder="today, end of week…"
        @update:model-value="(text) => e.setRuleValue(r, text)"
      />
      <span class="tag yours">yours</span>
      <button type="button" class="bare-button press-box x" aria-label="Remove rule" @click="e.removeRule(i)">
        <Icon name="close" size="s" />
      </button>
    </div>
    <button type="button" class="text-button add-button" @click="e.addRule()">+ Add rule</button>
    <div v-if="ruleError" class="err" role="alert">{{ ruleError.error }}</div>
    <template v-else-if="check">
      <div
        v-if="check.status.tone !== 'ok'"
        :class="check.status.tone === 'blocking' ? 'err' : 'mute'"
        role="status"
        aria-label="Rule check"
      >
        {{ check.status.text }}
      </div>
      <div v-else class="ok" role="status" aria-label="Rule check">
        <Icon name="check" size="s" />
        {{ check.status.text }}
      </div>
    </template>
  </section>
</template>

<style scoped>
.label {
  margin-bottom: var(--space-3);
}

.mute {
  font-size: var(--text-note);
  color: var(--mute);
}

.form-control.static {
  display: block;
  /* stylelint-disable-next-line declaration-property-unit-allowed-list -- R-333: the field's 1px border (`.form-control`), which no token names; the rest is the field's own height */
  line-height: calc(max(var(--field-h), var(--press-min)) - 2px); /* level with a field's text */
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag {
  margin-left: auto;
  font-size: var(--text-hint);
  color: var(--mute);
}

.tag.yours {
  color: var(--acc);
}

.x {
  margin-left: auto;
  padding: var(--space-1);
}

.rule {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  font-size: var(--text-ui);
}

/* `:deep`: a rule's value box is ValueBox's text box (two roots: the box and its list), which this scope can't mark. */
.rule :deep(.form-control) {
  padding: 0 var(--space-1);
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}

.rule .tag {
  grid-column: 4;
}

.rule .x {
  grid-column: 5;
  margin-left: 0;
}

.err {
  margin: calc(-1 * var(--space-1)) 0 var(--space-3);
  font-size: var(--text-note);
  color: var(--red);
}

.ok {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-note);
  color: var(--ok);
}

/* B-97: too narrow for a rule's three fields on one line (the phone: squeezed to "Do d…", "se"; the editor's one narrow width, D88, R-352): the field, the action
   and the × on the first line, the value and its tag under them. In the editor's main column (ViewEditor.vue). */
@container editor-main (width < 720px) {
  .rule {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    grid-template-areas:
      'field action x'
      'value value tag';
    row-gap: var(--space-2);
  }

  .rule > :nth-child(1) {
    grid-area: field;
  }

  .rule > :nth-child(2) {
    grid-area: action;
  }

  .rule > :deep(:nth-child(3):not(.tag)) {
    grid-area: value;
  }

  .rule .tag {
    grid-area: tag;
  }

  .rule .x {
    grid-area: x;
  }
}
</style>
