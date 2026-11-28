<script setup lang="ts">
// [PROP-02] A select property's options in Settings → Properties, highest first: each one's order, colour, label, how
// many tasks use it, and Remove (while one does, drawn disabled but still pressable, [PROP-26]: its tooltip says why,
// and a press sends the removal, whose refusal's toast says it to a finger and the keyboard). Each change goes to the
// panel as an edit of the option list.
import { optionInUseText, plural } from '@cinnabar/core';
import { optionColor, type PropId } from '@cinnabar/filter';
import { movedOption, recoloredOption, withoutOption, type OptionDraft } from '../logic/property-options';
import type { EditableProperty } from '../logic/screens';
import Icon from './Icon.vue';
import OptionLabelField from './OptionLabelField.vue';

const props = defineProps<{
  property: PropId;
  options: EditableProperty['options'];
  /** How many tasks use each option, by its id. */
  counts: Readonly<Record<string, number>> | undefined;
}>();
const emit = defineEmits<{
  /** An edit of the option list (`property-options.ts`), null when it changes nothing. */
  edit: [edit: (opts: readonly OptionDraft[]) => OptionDraft[] | null];
  /** A label typed for an option, on the property and option it was typed for. */
  relabel: [propertyId: PropId, optionId: string, label: string];
}>();
const users = (option: string): number => props.counts?.[option] ?? 0;
</script>

<template>
  <ol class="options">
    <li v-for="(o, i) in options" :key="o.id" class="option">
      <span class="order">
        <button
          type="button"
          class="bare-button press-box"
          :aria-label="`Move ${o.label} up`"
          :disabled="i === 0"
          @click="emit('edit', (list) => movedOption(list, i, -1))"
        >
          <Icon name="chevron-up" size="xs" />
        </button>
        <button
          type="button"
          class="bare-button press-box"
          :aria-label="`Move ${o.label} down`"
          :disabled="i === options.length - 1"
          @click="emit('edit', (list) => movedOption(list, i, 1))"
        >
          <Icon name="chevron-down" size="xs" />
        </button>
      </span>
      <button
        type="button"
        class="dot press-box"
        :class="optionColor(o.color)"
        :aria-label="`Colour of ${o.label}`"
        @click="emit('edit', (list) => recoloredOption(list, i))"
      />
      <OptionLabelField
        :label="o.label"
        :property="property"
        :option="o.id"
        :place="i + 1"
        @relabel="(p, id, label) => emit('relabel', p, id, label)"
      />
      <span class="count">{{ plural(users(o.id), 'task', 'tasks') }}</span>
      <button
        type="button"
        class="remove bare-button press-box"
        :aria-label="`Remove ${o.label}`"
        :title="users(o.id) > 0 ? optionInUseText(o.label, users(o.id)) : undefined"
        :aria-disabled="users(o.id) > 0"
        @click="emit('edit', (list) => withoutOption(list, i))"
      >
        <Icon name="close" size="s" />
      </button>
    </li>
  </ol>
</template>

<style scoped>
.options {
  container: options / inline-size;
  margin: calc(-1 * var(--space-2)) 0 0;
  padding: var(--space-1) var(--space-2);
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--radius-box);
  background: var(--pane);
}

.option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--option-row-min-h);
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
.remove[aria-disabled='true'] {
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

.dot.red {
  --dot: var(--red);
}

.dot.star {
  --dot: var(--star);
}

.dot.acc {
  --dot: var(--acc);
}

.dot.ok {
  --dot: var(--ok);
}

.dot.mute {
  --dot: var(--line);
}

/* [UI-87] [UI-32] Narrow, as on the phone: an option's label and count on one line, its colour, order and Remove under
   them, each a finger's size there (D74) */
@container options (width < 480px) {
  .option {
    display: grid;
    grid-template-areas: 'label label label count' 'dot order . remove';
    grid-template-columns: auto auto 1fr auto;
    align-items: center;
    gap: var(--space-half) var(--space-3);
    height: auto;
    padding: var(--space-1) 0;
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

.count {
  font-size: var(--text-count);
  color: var(--mute);
}
</style>
