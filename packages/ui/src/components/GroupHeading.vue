<script setup lang="ts">
// [UI-43] [CMD-55] ADR 212's amendment (b): a group's heading (a date's or a choice property's) folds its group, a click or
// a tap: its chevron, its label and, muted, how many of its tasks match.
import { plural } from '@cinnabar/core';
import { computed } from 'vue';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

const props = defineProps<{ group: string; title: string; count: number; folded: boolean }>();
/** [UI-30] ADR 212's amendment (b) point 6: what a screen reader says of it, "P1, 4 tasks, folded" (the rotor's list of headings says the name alone, review F2 of bbcbcad). */
const spoken = computed(
  () => `${props.title}, ${plural(props.count, 'task', 'tasks')}${props.folded ? ', folded' : ''}`,
);
</script>

<template>
  <CommandButton
    :command="folded ? 'view.unfoldGroup' : 'view.foldGroup'"
    :args="{ group }"
    hide-key
    class="group-fold bare-button"
    :aria-expanded="!folded"
    :aria-label="spoken"
  >
    <Icon :name="folded ? 'chevron-right' : 'chevron-down'" size="xs" :stroke="2.25" />
    <span class="group-title">{{ title }}</span
    ><span class="group-count">{{ `· ${count}` }}</span>
  </CommandButton>
</template>

<style scoped>
/* in the heading's type, its chevron in the rows' gutter */
.group-fold {
  display: inline-flex;
  align-items: baseline;
  gap: var(--row-gap);
  margin-left: calc(-1 * var(--chevron-box));
  font: inherit;
  color: inherit;
}

.group-fold :deep(svg) {
  width: var(--chevron-box);
  align-self: center;
}

.group-count {
  color: var(--mute);
  font-family: var(--font-body);
  font-size: var(--text-count);
  font-weight: var(--weight-regular);
}
</style>
