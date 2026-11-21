<script setup lang="ts">
// [UI-25] [UI-24] The phone's floating +: New task, which opens the quick-add sheet (D75). [UI-85] The selection mode's
// bar stands in its place. [UI-96] Under a finger at any size: on an iPad, at the bottom right of the list's column.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ inColumn?: boolean | undefined }>();
</script>

<template>
  <CommandButton command="task.new" icon class="float-add" :class="{ 'in-column': inColumn }"
    ><Icon name="plus" :size="24" :stroke="2"
  /></CommandButton>
</template>

<style scoped>
/* [UI-25] At the bottom right, above the home indicator and the keyboard (`--screen-bottom`, [UI-88]) */
.float-add {
  position: fixed;
  right: calc(var(--fab-gap) + var(--safe-right));
  bottom: calc(var(--fab-gap) + var(--screen-bottom));
  z-index: var(--layer-float);
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--fab-size);
  height: var(--fab-size);
  border: 0;
  border-radius: 50%;
  background: var(--acc);
  color: var(--pane);
  box-shadow: var(--shadow-callout);
  cursor: pointer;
}

/* [UI-96] an iPad: in the list's column (`AppShell`'s main), never over a task's pane */
.float-add.in-column {
  position: absolute;
}
</style>
