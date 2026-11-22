<script setup lang="ts">
// [UI-58] ADR 218 decision 2: a sidebar group's panel in Settings → Views: its name (Enter renames it, [DATA-44]), how many
// views it holds, Move up and down, and Delete, which asks nothing ([DATA-67]); an empty group's says how to fill it.
import { plural, renamesGroup } from '@cinnabar/core';
import { computed, nextTick, ref, watch } from 'vue';
import { useCommand } from '../logic/key-hints';
import { useDraft } from '../logic/draft';
import type { SettingsViewGroup } from '../logic/screens';
import CommandButton from './CommandButton.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsPanel from './SettingsPanel.vue';

const props = defineProps<{
  group: SettingsViewGroup & { id: string };
  /** Why the name typed was refused. */
  error: string | null;
  /** A request to focus the name field (*Rename sidebar group…*): a new count each time. */
  focus: number;
}>();
const emit = defineEmits<{ rename: [name: string]; /** The focus asked for is taken. */ focused: [] }>();
const { titleOf } = useCommand();

// The field starts with the name; choosing another group starts it again, dropping what was typed (`useDraft`, R-79).
const draft = useDraft({ source: () => props.group.name, key: () => props.group.id });
const field = ref<HTMLInputElement | null>(null);
/** [CMD-62] The name typed renames nothing when it is the name it has, spaces aside: the command's own rule (R-521). */
const unchanged = computed(() => !renamesGroup(draft.text.value, props.group.name));
function rename() {
  if (!unchanged.value) emit('rename', draft.text.value);
}
watch(
  () => props.focus,
  async (n) => {
    if (!n) return;
    await nextTick();
    field.value?.focus();
    field.value?.select();
    emit('focused');
  },
  { immediate: true },
);
</script>

<template>
  <SettingsPanel label="Sidebar group" eyebrow="Sidebar group">
    <h2 class="title panel-title">{{ group.name }}</h2>
    <form class="rename" @submit.prevent="rename">
      <input
        ref="field"
        v-model="draft.text.value"
        class="field form-control"
        aria-label="Sidebar group name"
        spellcheck="false"
        autocomplete="off"
      />
      <button type="submit" class="button strong" :disabled="unchanged">Rename</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="count">{{ plural(group.views.length, 'view', 'views') }}</div>
    <p v-if="!group.views.length" class="empty">
      No views yet. Choose this group for a view here, or use <em>{{ titleOf('view.moveToGroup') }}</em> on a view in
      the sidebar.
    </p>
    <div class="moves">
      <CommandButton
        v-slot="{ label }"
        command="group.moveUp"
        class="button"
        :group="group.id"
        :disabled="!group.moves.up"
        >{{ label }}</CommandButton
      >
      <CommandButton
        v-slot="{ label }"
        command="group.moveDown"
        class="button"
        :group="group.id"
        :disabled="!group.moves.down"
        >{{ label }}</CommandButton
      >
    </div>
    <div class="boxes">
      <SettingsBox title="Delete sidebar group">
        <p>Its views move to Saved views. Can be undone.</p>
        <template #action
          ><CommandButton v-slot="{ label }" command="group.delete" class="button" :group="group.id">{{
            label
          }}</CommandButton></template
        >
      </SettingsBox>
    </div>
  </SettingsPanel>
</template>

<style scoped>
.rename {
  display: flex;
  gap: 8px;
}

.rename .field {
  flex: 1;
  min-width: 0;
}

.count,
.empty {
  font-size: var(--text-note);
  color: var(--mute);
}

.moves {
  display: flex;
  flex-wrap: wrap; /* the phone's width */
  gap: 8px;
}

.boxes {
  margin-top: auto;
}

.error {
  color: var(--red);
}
</style>
