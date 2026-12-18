<script setup lang="ts">
// The Trash ([UI-63]), wired to the store: its rows, the selected one, a row's commands and menu, and on the phone a
// view's bar ([UI-24]). `focus` gives its list the keys ([CMD-32]).
import { TrashScreen } from '@cinnabar/ui';
import { ref } from 'vue';
import type { AppStore } from './store';

defineProps<{ store: AppStore }>();
const screen = ref<InstanceType<typeof TrashScreen>>();
defineExpose({ focus: () => screen.value?.focus() });
</script>

<template>
  <TrashScreen
    ref="screen"
    :rows="store.trashRows.value"
    :selected="store.state.trash.selected"
    :commands="store.trashCommands.value"
    :menu-open="store.state.menu === 'trash'"
    :before-menu="(id) => store.trashActions.menuReady(id)"
    :phone="store.state.phone"
    @menu="(open) => store.menuShown('trash', open)"
    @select="(id) => store.trashActions.select(id)"
  />
</template>
