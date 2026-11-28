<script setup lang="ts">
// [UI-103] [UI-51] A task's Repeat row in a pane (ADR 204 decisions 17 and 18), worded by core (`repeatRow`, `bulkRepeatRow`):
// the repeat, which opens the repeat picker; what completing would do under it; *Remove repeat* for one that can't be read;
// a done occurrence's series as a link (*Open its series*). The single-task pane and the several-tasks pane both draw it.
import type { RepeatRow } from '@cinnabar/core';
import CommandButton from './CommandButton.vue';
import FieldRow from './FieldRow.vue';

defineProps<{ repeat: RepeatRow }>();
</script>

<template>
  <FieldRow label="Repeat">
    <div class="repeat">
      <CommandButton
        v-if="repeat.picks"
        command="task.setRepeat"
        class="text-button field-value"
        :class="{ empty: repeat.empty }"
        >{{ repeat.text }}</CommandButton
      >
      <CommandButton v-else-if="repeat.series" command="task.openSeries" class="text-button field-value series">{{
        repeat.text
      }}</CommandButton>
      <span v-else class="field-value">{{ repeat.text }}</span>
      <span v-if="repeat.note" class="note">{{ repeat.note }}</span>
      <CommandButton
        v-if="repeat.unreadable"
        v-slot="{ label }"
        command="task.removeRepeat"
        class="text-button remove"
        >{{ label }}</CommandButton
      >
    </div>
  </FieldRow>
</template>

<style scoped>
.repeat {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding-block: var(--space-1);
}

.empty {
  color: var(--mute);
}

.series {
  color: var(--acc);
}

.note {
  font-size: var(--text-hint);
  color: var(--mute);
}

.remove {
  font-size: var(--text-hint);
  color: var(--acc);
}
</style>
