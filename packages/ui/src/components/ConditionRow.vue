<script setup lang="ts">
// [UI-21] One condition of the view editor's Builder (ADR 132): its field, operator and value, or a
// condition the Builder can't edit shown as text, and its ×. The editor draws it at the top level and in
// a group, and lays the row out (`.cond`).
import { findField, isSql, LIST_OPS, typeLabel, type Op, type SchemaContext } from '@cinnabar/filter';
import { computed } from 'vue';
import { opLabel, opsFor, type BuilderCondition, type BuilderCustom } from '../logic/builder';
import { filterFields } from '../logic/editor';
import Icon from './Icon.vue';
import ValueBox from './ValueBox.vue';

const props = defineProps<{ item: BuilderCondition | BuilderCustom; ctx: SchemaContext; tags: readonly string[] }>();
const emit = defineEmits<{
  field: [c: BuilderCondition, field: string];
  op: [c: BuilderCondition, op: Op];
  value: [c: BuilderCondition, text: string];
  remove: [];
}>();

const FILTER_FIELDS = computed(() => filterFields(props.ctx));
/** The condition, when the Builder can edit it (a narrowed copy the template's loops keep). */
const condition = computed(() => (props.item.kind === 'condition' ? props.item : null));
const typeOf = (field: string) => findField(props.ctx, field)?.type ?? 'text';
const isProperty = (field: string) => findField(props.ctx, field)?.property !== undefined; // R-215: filter's one lookup, as the field's type
const needsValue = (op: Op) => op !== 'is_empty' && op !== 'not_empty';
const valuePlaceholder = (c: BuilderCondition) =>
  (
    ({
      date: 'today, fri, this week, next 7d…',
      tags: 'work, vps',
      select: 'P2',
      duration: '1h',
      number: '0',
      status: 'open',
    }) as Record<string, string>
  )[typeOf(c.field)] ?? 'value';
const selected = (ev: Event) => (ev.target as HTMLSelectElement).value;
</script>

<template>
  <div class="cond">
    <template v-if="condition">
      <select
        :value="condition.field"
        class="form-control"
        aria-label="Field"
        @change="emit('field', condition, selected($event))"
      >
        <option v-for="f in FILTER_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
      </select>
      <select
        :value="condition.op"
        class="form-control"
        aria-label="Operator"
        @change="emit('op', condition, selected($event) as Op)"
      >
        <option v-for="op in opsFor(ctx, condition.field)" :key="op" :value="op">
          {{ opLabel(typeOf(condition.field), op) }}
        </option>
      </select>
      <ValueBox
        v-if="needsValue(condition.op)"
        class="value"
        :model-value="condition.value"
        :box="{ field: condition.field, list: LIST_OPS.includes(condition.op) }"
        :schema="ctx"
        :tags="tags"
        label="Value"
        :placeholder="valuePlaceholder(condition)"
        @update:model-value="(text) => emit('value', condition!, text)"
      />
      <span v-if="isProperty(condition.field)" class="kind"
        >custom · {{ typeLabel(typeOf(condition.field), 'hint') }}</span
      >
    </template>
    <code v-else-if="item.kind === 'custom'" class="custom"
      >{{ isSql(item.node) ? 'custom SQL: ' : '' }}{{ item.text }}</code
    >
    <button type="button" class="bare-button press-box remove" aria-label="Remove condition" @click="emit('remove')">
      <Icon name="close" :size="14" />
    </button>
  </div>
</template>

<style scoped>
/* The value box's text box, inside ValueBox (two roots: the box and its list), so `:deep`. */
:deep(.value) {
  width: var(--condition-value-w);
}

.kind {
  font-size: var(--text-hint);
  color: var(--mute);
}

.custom {
  padding: 6px 10px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-family: var(--font-mono);
  font-size: var(--text-note);
}

.remove {
  margin-left: auto;
  padding: 4px;
}
</style>
